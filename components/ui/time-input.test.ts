import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  id: 0,
  refIndex: 0,
  refs: [] as Array<{ current: unknown }>,
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useId: () => `time-input-${++hooks.id}`,
    useRef: (initialValue: unknown) => {
      const index = hooks.refIndex++;
      hooks.refs[index] ??= { current: initialValue };
      return hooks.refs[index];
    },
    useState: (initialValue: number) => [initialValue, () => undefined],
    useLayoutEffect: () => undefined,
  };
});

vi.mock("@/components/ui/input", () => ({ Input: "input" }));
vi.mock("@/components/ui/select", () => ({
  Select: "select",
  SelectContent: "select-content",
  SelectItem: "select-item",
  SelectTrigger: "select-trigger",
  SelectValue: "select-value",
}));

import { TimeInput } from "./time-input";

function inputProps(value: string, onChange: (next: string) => void, error: string | null = null) {
  hooks.refIndex = 0;
  const tree = TimeInput({
    value,
    period: "PM",
    onChange,
    onPeriodChange: () => undefined,
    error,
  });
  const input = tree.props.children[1].props.children[0];
  return input.props as {
    value: string;
    onChange: (event: { currentTarget: { value: string; selectionStart: number }; nativeEvent: { inputType: string } }) => void;
    onPaste: (event: { currentTarget: { selectionStart: number; selectionEnd: number }; clipboardData: { getData: (type: string) => string }; preventDefault: () => void }) => void;
  };
}

function typeCharacter(value: string, character: string, onChange: (next: string) => void, inputType = "insertText") {
  const props = inputProps(value, onChange);
  const nextValue = `${value}${character}`;
  props.onChange({
    currentTarget: { value: nextValue, selectionStart: nextValue.length },
    nativeEvent: { inputType },
  });
}

function typeDigits(digits: string) {
  let value = "";
  for (const character of digits) {
    typeCharacter(value, character, (next) => { value = next; });
  }
  return { value, props: inputProps(value, () => undefined) };
}

describe("shared TimeInput live formatting", () => {
  beforeEach(() => {
    hooks.id = 0;
    hooks.refIndex = 0;
    hooks.refs = [];
  });

  it("inserts the colon as the third digit is typed", () => {
    let value = "";
    typeCharacter(value, "3", (next) => { value = next; });
    expect(value).toBe("3");
    typeCharacter(value, "0", (next) => { value = next; });
    expect(value).toBe("3:0");
    typeCharacter(value, "0", (next) => { value = next; });
    expect(value).toBe("3:00");
    expect(inputProps(value, () => undefined).value).toBe("3:00");
  });

  it.each([
    ["930", "9:30"],
    ["0300", "03:00"],
    ["1230", "12:30"],
  ])("formats %s as %s while typing", (digits, expected) => {
    expect(typeDigits(digits).props.value).toBe(expected);
  });

  it("recognizes four-digit continuation when the browser omits inputType", () => {
    let value = "";
    for (const character of "0300") {
      typeCharacter(value, character, (next) => { value = next; }, "");
    }
    expect(value).toBe("03:00");
  });

  it("filters unsupported change payloads and caps typed digits in the TimeInput handler", () => {
    let value = "";
    inputProps(value, (next) => { value = next; }).onChange({
      currentTarget: { value: "letters 6@3#0!", selectionStart: 14 },
      nativeEvent: { inputType: "insertText" },
    });
    expect(value).toBe("6:30");

    inputProps(value, (next) => { value = next; }).onChange({
      currentTarget: { value: "13:00", selectionStart: 5 },
      nativeEvent: { inputType: "insertFromPaste" },
    });
    expect(value).toBe("6:30");

    inputProps(value, (next) => { value = next; }).onChange({
      currentTarget: { value: "12345", selectionStart: 5 },
      nativeEvent: { inputType: "insertFromPaste" },
    });
    expect(value).toBe("6:30");
  });

  it("allows valid paste and prevents invalid or out-of-range paste before input changes", () => {
    const onChange = vi.fn();
    const pasteEvent = (text: string) => ({
      currentTarget: { selectionStart: 0, selectionEnd: 4 },
      clipboardData: { getData: () => text },
      preventDefault: vi.fn(),
    });
    const validPaste = pasteEvent("12:59");
    inputProps("6:30", onChange).onPaste(validPaste);
    expect(validPaste.preventDefault).not.toHaveBeenCalled();

    for (const text of ["56:66", "13:00", "6:60", "00:30", "12345"]) {
      const invalidPaste = pasteEvent(text);
      inputProps("6:30", onChange).onPaste(invalidPaste);
      expect(invalidPaste.preventDefault).toHaveBeenCalledOnce();
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps deletion and mid-field editing usable", () => {
    let value = typeDigits("300").value;
    const props = inputProps(value, (next) => { value = next; });
    props.onChange({
      currentTarget: { value: "3:0", selectionStart: 3 },
      nativeEvent: { inputType: "deleteContentBackward" },
    });
    expect(value).toBe("3:0");
    const editedProps = inputProps(value, (next) => { value = next; });
    editedProps.onChange({
      currentTarget: { value: "3:50", selectionStart: 3 },
      nativeEvent: { inputType: "insertText" },
    });
    expect(value).toBe("3:50");
    expect(inputProps(value, () => undefined).value).toBe("3:50");
  });

  it("leaves partial entry alone without displaying a validation error", () => {
    let value = "";
    const error: string | null = null;
    const update = (next: string) => { value = next; };
    typeCharacter(value, "3", update);
    expect(inputProps(value, update, error).value).toBe("3");
    typeCharacter(value, "0", update);
    expect(inputProps(value, update, error).value).toBe("3:0");
    expect(error).toBeNull();
  });
});
