import React from "react";
import styles from "../Admin.module.css";

export function SectionLoader({
text = "Ładowanie danych sekcji...",
}: {
text?: string;
}) {
return (
<div className={styles.stateBox} style={{ marginTop: 14 }}>
<div className={styles.spinner} />
<div>{text}</div>
</div>
);
}
