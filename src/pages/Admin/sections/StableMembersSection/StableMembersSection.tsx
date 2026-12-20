import React, { useEffect } from "react";
import { StableMembersSection as BaseStableMembersSection } from "@/components/StableMembersSection";
import type { AdminSectionProps } from "../../types/admin.types";

export function StableMembersSection({ isOpen, onLoaded }: AdminSectionProps) {
useEffect(() => {
if (isOpen) onLoaded();
}, [isOpen, onLoaded]);

if (!isOpen) return null;
return (
<div style={{ paddingTop: 16 }}>
<BaseStableMembersSection />
</div>
);
}
