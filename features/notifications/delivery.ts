import type { DeliveryInput, DeliveryStore, EmailProvider } from "./types";

export async function sendDeliveryAttempt(input: DeliveryInput, store: DeliveryStore, provider: EmailProvider) {
  const deliveryId = await store.create({
    eventType: input.eventType,
    relatedEntityType: input.relatedEntityType,
    relatedEntityId: input.relatedEntityId,
    templateKey: input.templateKey,
    channel: input.channel,
    recipientProfileId: input.recipientProfileId,
    recipientEmail: input.recipientEmail,
  });
  const message = input.eventType === "intake.submitted"
    ? {
      ...input.message,
      tags: [
        ...(input.message.tags ?? []).filter((tag) => !["notification_id", "notification_delivery_id", "notification_type"].includes(tag.name)),
        { name: "notification_id", value: deliveryId },
        { name: "notification_delivery_id", value: deliveryId },
        { name: "notification_type", value: "intake_notification" },
      ],
    }
    : input.message;
  const result = await provider.send(message);
  if (result.success) {
    await store.markSent(deliveryId, result.providerMessageId);
    return result;
  }
  await store.markFailed(deliveryId, result.errorCategory, result.errorMessage);
  return result;
}

export async function recordDeliveryFailure(input: Omit<DeliveryInput, "message">, store: DeliveryStore, errorCategory: string, errorMessage: string) {
  const deliveryId = await store.create(input);
  await store.markFailed(deliveryId, errorCategory, errorMessage);
}
