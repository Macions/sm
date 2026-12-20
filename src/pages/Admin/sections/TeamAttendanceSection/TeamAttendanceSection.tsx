import React, { useEffect } from "react";
import { TeamAttendanceSection as BaseTeamAttendanceSection } from "@/components/TeamAttendanceSection";
import type { AdminSectionProps } from "../../types/admin.types";

export function TeamAttendanceSection({ isOpen, onLoaded }: AdminSectionProps) {
useEffect(() => {
if (isOpen) onLoaded();
}, [isOpen, onLoaded]);

if (!isOpen) return null;
return (
<div style={{ paddingTop: 16 }}>
<BaseTeamAttendanceSection />
</div>
);
}
