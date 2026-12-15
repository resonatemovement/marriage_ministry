"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";

type Props = { previewUrl: string | null; photoUrl: string | null; alt: string; className?: string };

export function useProfilePhotoObjectUrl() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const currentUrl = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    };
  }, []);

  const showFile = useCallback((file: File | null) => {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = file ? URL.createObjectURL(file) : null;
    setPreviewUrl(currentUrl.current);
  }, []);

  return [previewUrl, showFile] as const;
}

export function ProfilePhotoPreview({ previewUrl, photoUrl, alt, className = "" }: Props) {
  const source = previewUrl ?? photoUrl;
  return source ? <Image src={source} alt={alt} width={96} height={96} unoptimized className={className} /> : null;
}
