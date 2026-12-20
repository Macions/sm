import React, { useEffect } from "react";
import { MeetingsChart } from "@/components/MeetingsChart";
import type { AdminSectionProps } from "../../types/admin.types";

export function MeetingsSection({ isOpen, onLoaded }: AdminSectionProps) {
useEffect(() => {
if (isOpen) onLoaded();
}, [isOpen, onLoaded]);

if (!isOpen) return null;
return (
<div style={{ paddingTop: 16 }}>
<MeetingsChart year={2026} title="Spotkania w SM" />
</div>
);
}
