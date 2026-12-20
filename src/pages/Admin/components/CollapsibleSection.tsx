import React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import styles from "../Admin.module.css";

interface CollapsibleSectionProps {
id: string;
title: string;
subtitle: string;
icon: React.ReactNode;
isOpen: boolean;
hasLoaded: boolean;
badgeText?: string;
onToggle: () => void;
children: React.ReactNode;
}

export function CollapsibleSection({
id,
title,
subtitle,
icon,
isOpen,
hasLoaded,
badgeText,
onToggle,
children,
}: CollapsibleSectionProps) {
return (
<section
id={id}
className={`${styles.accordion} ${isOpen ? styles["accordion--open"] : ""}`}
>
<button
type="button"
className={styles.accordion__header}
onClick={onToggle}
aria-expanded={isOpen}
>
<div className={styles.accordion__left}>
<div className={styles.accordion__iconBox}>{icon}</div>
<div>
<h2 className={styles.accordion__title}>{title}</h2>
<p className={styles.accordion__desc}>{subtitle}</p>
</div>
</div>
<div className={styles.accordion__right}>
{badgeText && (
<span className={styles.accordion__pill}>{badgeText}</span>
)}
<span
className={`${styles.accordion__pill} ${
hasLoaded ? styles["accordion__pill--loaded"] : ""
}`}
>
{hasLoaded ? "Załadowano" : "Ładuje po otwarciu"}
</span>
{isOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
</div>
</button>

{isOpen && <div className={styles.accordion__body}>{children}</div>}
</section>
);
}
