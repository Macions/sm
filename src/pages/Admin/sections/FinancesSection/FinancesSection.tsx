import React, { useEffect } from "react";
import { RevenueChart } from "@/components/RevenueChart";
import type { AdminSectionProps } from "../../types/admin.types";

export function FinancesSection({ isOpen, onLoaded }: AdminSectionProps) {
useEffect(() => {
if (isOpen) onLoaded();
}, [isOpen, onLoaded]);

if (!isOpen) return null;
return (
<div style={{ paddingTop: 16 }}>
<RevenueChart year={2026} title="Przychody i wydatki" />
</div>
);
}
