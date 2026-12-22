import React, { useEffect, useMemo, useRef, useState } from "react";
import {
	Plus,
	Wrench,
	Bug,
	X,
	CheckCircle2,
	Calendar,
	ChevronRight,
} from "lucide-react";
import styles from "./WhatsNewModal.module.css";

export type ChangelogCategory = "feature" | "improvement" | "fix";

export interface ChangelogItem {
	id: string;
	category: ChangelogCategory;
	title: string;
	description?: string;
}

export interface ChangelogRelease {
	version: string;
	date: string;
	headline: string;
	items: ChangelogItem[];
}

interface WhatsNewModalProps {
	isOpen: boolean;
	onClose: () => void;
	releases?: ChangelogRelease[];
	storageKey?: string;
}

const DEFAULT_RELEASES: ChangelogRelease[] = [
	{
		version: "v2.12.5",
		date: "22.12.2026",
		headline: "Nowy wygląd systemu i poprawki wniosków urlopowych",
		items: [
			{
				id: "2.12.5-1",
				category: "fix",
				title: "Naprawa akceptowania wniosków urlopowych",
				description:
					"Naprawiono mechanizm akceptowania wniosków urlopowych, który nie działał prawidłowo.",
			},
			{
				id: "2.12.5-2",
				category: "improvement",
				title: "Całkowita zmiana wyglądu systemu",
				description:
					"Przeprojektowano interfejs całego systemu, zmieniając układ elementów, wygląd poszczególnych widoków oraz ogólną estetykę aplikacji.",
			},
		],
	},
	{
		version: "v2.12.4",
		date: "21.12.2026",
		headline: "Anonimowość ankiety ewaluacyjnej i podgląd zbiorczy odpowiedzi",
		items: [
			{
				id: "2.12.4-1",
				category: "fix",
				title: "Anonimowość odpowiedzi w ankiecie ewaluacyjnej",
				description:
					"Zarząd oraz administratorzy nie widzą już kto z konta w systemie wysłał ankietę — odpowiedzi można wysyłać anonimowo, a rozróżnienie opiera się wyłącznie na polu „Imię i nazwisko” z formularza.",
			},
			{
				id: "2.12.4-2",
				category: "improvement",
				title: "Podział odpowiedzi na widoki zbiorcze, po pytaniu i po osobie",
				description:
					"W modalu odpowiedzi dodano statystyki zbiorcze, tabelę podglądu dla pojedynczego pytania, zwijane karty wypełnień oraz eksport do CSV.",
			},
		],
	},
	{
		version: "v2.12.3",
		date: "21.12.2026",
		headline:
			"Dowolne przypisywanie zadań, poprawka ankiety ewaluacyjnej i zakładka zaległości",
		items: [
			{
				id: "2.12.3-1",
				category: "feature",
				title: "Przypisywanie zadań innym przez każdego użytkownika",
				description:
					"Z możliwości dodawania zadań innym osobom nie korzystają już wyłącznie koordynatorzy, administratorzy i zarząd — teraz może to zrobić każdy.",
			},
			{
				id: "2.12.3-2",
				category: "fix",
				title: "Poprawka widoczności odpowiedzi w ankiecie ewaluacyjnej",
				description:
					"Naprawiono wyświetlanie odpowiedzi w ankiecie ewaluacyjnej — podgląd jest teraz ograniczony wyłącznie do zarządu oraz administratorów.",
			},
			{
				id: "2.12.3-3",
				category: "feature",
				title: "Zakładka zaległych zadań koordynatorów dla zarządu",
				description:
					"Zadania zlecone przez koordynatorów członkom, które nie zostały wykonane w terminie, trafiają teraz do osobnej zakładki widocznej dla zarządu.",
			},
		],
	},
	{
		version: "v2.12.2",
		date: "20.12.2026",
		headline: "Ankiety, zadania zespołowe i rozbudowane zarządzanie projektami",
		items: [
			{
				id: "2.12.2-1",
				category: "feature",
				title: "Tworzenie ankiet przez koordynatorów",
				description:
					"Koordynatorzy mogą tworzyć ankiety, wskazywać osoby uprawnione do udzielenia odpowiedzi i zarządzać ich przebiegiem. Po uruchomieniu ankieta wyświetla się uczestnikom na całym ekranie.",
			},
			{
				id: "2.12.2-2",
				category: "feature",
				title: "Zadania przypisywane zespołom i projektom",
				description:
					"Umożliwiono przypisywanie zadań całym zespołom oraz projektom. Zadanie jest widoczne dla wszystkich członków, a koordynator otrzymuje domyślną odpowiedzialność za jego realizację. Pozostali członkowie mogą również samodzielnie zgłaszać się do wykonania zadania.",
			},
			{
				id: "2.12.2-3",
				category: "feature",
				title: "Etapy i terminy realizacji projektów",
				description:
					"Koordynatorzy mogą określać poszczególne etapy projektu oraz wyznaczać terminy ich zakończenia. W przypadku opóźnień zarząd i koordynatorzy otrzymują automatyczne powiadomienia mailowe.",
			},
			{
				id: "2.12.2-4",
				category: "improvement",
				title: "Przypisywanie funkcji i odpowiedzialności w projektach",
				description:
					"Przy każdym projekcie koordynator może określić osoby odpowiedzialne za konkretne obszary, takie jak promocja, organizacja miejsca czy logistyka. System podpowiada dostępne funkcje i rekomenduje tworzenie zadań związanych z przypisanymi obowiązkami.",
			},
			{
				id: "2.12.2-5",
				category: "feature",
				title: "Alerty dotyczące nieobecności na spotkaniach",
				description:
					"Na stronie głównej wyświetlane są ostrzeżenia dotyczące osób, które były nieobecne na co najmniej dwóch z trzech ostatnich spotkań miesięcznych.",
			},
		],
	},
	{
		version: "v2.12.1",
		date: "20.12.2026",
		headline: "Poprawki wyświetlania zadań i statusów grupowych",
		items: [
			{
				id: "2.12.1-1",
				category: "feature",
				title: "Zakładka „Przydzielone przeze mnie”",
				description:
					"Dodano osobny widok z listą wszystkich zadań utworzonych przez użytkownika i przekazanych innym osobom.",
			},
			{
				id: "2.12.1-2",
				category: "fix",
				title: "Prawidłowy status zadań grupowych",
				description:
					"Zadania wieloosobowe, w których użytkownik wykonał już swoją część, nie wyświetlają się u niego jako „Do zrobienia” — pokazywany jest jego rzeczywisty status.",
			},
		],
	},
	{
		version: "v2.12.0",
		date: "19.12.2026",
		headline:
			"Rozszerzenia dla zespołów, panelu administracyjnego, składek i filtrów",
		items: [
			{
				id: "2.12.0-1",
				category: "improvement",
				title: "Dodatkowe zespoły w zakładce „Mój zespół”",
				description:
					"Widok uwzględnia teraz również zespoły takie jak Rozwój SM, Forum Młodych i pozostałe jednostki.",
			},
			{
				id: "2.12.0-2",
				category: "feature",
				title: "Alert o osobach bez przypisanego zespołu",
				description:
					"Zarząd otrzymuje powiadomienie, gdy członek nie jest przypisany do żadnego zespołu.",
			},
			{
				id: "2.12.0-3",
				category: "feature",
				title: "Alert o projektach bez zadań w panelu administracyjnym",
				description:
					"System wskazuje projekty, do których nie przydzielono jeszcze żadnych zadań.",
			},
			{
				id: "2.12.0-4",
				category: "feature",
				title: "Powiadomienia po akceptacji wniosku o zmianę filaru",
				description:
					"Po pozytywnym rozpatrzeniu wniosku dział IT oraz koordynatorzy otrzymują informację lub zmiana jest nanoszona automatycznie w systemach.",
			},
			{
				id: "2.12.0-5",
				category: "feature",
				title: "Ranking terminowości wykonywania zadań",
				description:
					"Dodano zestawienie procentowe osób wykonujących zadania w terminie — również w widoku zespołów.",
			},
			{
				id: "2.12.0-6",
				category: "feature",
				title: "Miesięczne statystyki terminowości w panelu administracyjnym",
				description:
					"Podsumowanie liczby zadań zrealizowanych w danym miesiącu w terminie oraz po terminie dla poszczególnych zespołów.",
			},
			{
				id: "2.12.0-7",
				category: "feature",
				title: "Automatyczny mail o zaległych składkach (od 30 zł)",
				description:
					"Gdy zaległość danej osoby osiągnie 30 zł, zarząd otrzymuje powiadomienie mailowe.",
			},
			{
				id: "2.12.0-8",
				category: "feature",
				title: "Wniosek o zwolnienie ze składek",
				description:
					"W zakładce „Wnioski” dodano możliwość złożenia wniosku o zwolnienie z opłacania składek.",
			},
			{
				id: "2.12.0-9",
				category: "feature",
				title: "Nowe filtry w zakładce „Zadania”",
				description:
					"Dodano filtrowanie m.in. po osobach, priorytetach oraz zadaniach spóźnionych.",
			},
			{
				id: "2.12.0-10",
				category: "improvement",
				title: "Sortowanie zadań po dacie",
				description:
					"Możliwość sortowania listy zadań od najnowszych do najstarszych oraz odwrotnie.",
			},
			{
				id: "2.12.0-11",
				category: "feature",
				title: "Top 10 najwyższej i najniższej frekwencji",
				description:
					"W panelu administracyjnym dodano zestawienie 10 osób z najwyższą oraz 10 z najniższą frekwencją.",
			},
			{
				id: "2.12.0-12",
				category: "improvement",
				title: "Podgląd szczegółów zadań członków w „Mój zespół”",
				description:
					"Umożliwiono otwieranie szczegółów zadań przypisanych do członków zespołu bezpośrednio z tego widoku.",
			},
			{
				id: "2.12.0-13",
				category: "feature",
				title: "Projekty niefilarowe",
				description:
					"Podczas tworzenia nowego projektu można oznaczyć go jako projekt niefilarowy.",
			},
			{
				id: "2.12.0-14",
				category: "feature",
				title: "Powiadomienie mailowe po przekroczeniu terminu zadania",
				description:
					"System wysyła wiadomość e-mail w momencie przekroczenia wyznaczonego terminu realizacji zadania.",
			},
			{
				id: "2.12.0-15",
				category: "feature",
				title: "Rekomendacja osób do przydziału zadań w „Mój zespół”",
				description:
					"System podpowiada 3 osoby w zespole z najmniejszą liczbą aktualnie przypisanych zadań.",
			},
		],
	},
];

const CATEGORY_META: Record<
	ChangelogCategory,
	{ label: string; icon: React.ReactNode; className: string }
> = {
	feature: {
		label: "Nowość",
		icon: <Plus size={13} />,
		className: styles.badgeFeature,
	},
	improvement: {
		label: "Ulepszenie",
		icon: <Wrench size={13} />,
		className: styles.badgeImprovement,
	},
	fix: {
		label: "Poprawka",
		icon: <Bug size={13} />,
		className: styles.badgeFix,
	},
};

export const WhatsNewModal: React.FC<WhatsNewModalProps> = ({
	isOpen,
	onClose,
	releases = DEFAULT_RELEASES,
	storageKey = "whats_new_seen_version",
}) => {
	const [selectedVersion, setSelectedVersion] = useState<string>(
		releases[0]?.version || "",
	);

	useEffect(() => {
		if (!releases.length) return;
		const exists = releases.some((r) => r.version === selectedVersion);
		if (!exists) {
			setSelectedVersion(releases[0].version);
		}
	}, [releases, selectedVersion]);

	useEffect(() => {
		if (!isOpen) return;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose]);

	const activeRelease = useMemo(
		() =>
			releases.find((r) => r.version === selectedVersion) ||
			releases[0] ||
			null,
		[releases, selectedVersion],
	);

	if (!isOpen || !activeRelease) return null;

	const handleAcknowledge = () => {
		try {
			localStorage.setItem(
				storageKey,
				releases[0]?.version || activeRelease.version,
			);
		} catch {
			// ignorujemy błędy localStorage
		}

		onClose();
	};

	return (
		<div className={styles.backdrop} onClick={handleAcknowledge}>
			<div
				className={styles.modal}
				role="dialog"
				aria-modal="true"
				aria-labelledby="whats-new-title"
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.hero}>
					<div className={styles.heroTop}>
						<span className={styles.pill}>Co nowego w systemie</span>
						<button
							type="button"
							className={styles.closeBtn}
							onClick={handleAcknowledge}
							aria-label="Zamknij"
						>
							<X size={18} />
						</button>
					</div>

					<h2 id="whats-new-title" className={styles.title}>
						{activeRelease.headline}
					</h2>

					<div className={styles.meta}>
						<span className={styles.versionTag}>{activeRelease.version}</span>
						<span className={styles.dateTag}>
							<Calendar size={13} />
							{activeRelease.date}
						</span>
					</div>
				</div>

				{releases.length > 1 && (
					<div className={styles.versionsBar} aria-label="Wersje zmian">
						{releases.map((rel) => {
							const active = rel.version === activeRelease.version;

							return (
								<button
									key={rel.version}
									type="button"
									className={`${styles.versionBtn} ${
										active ? styles.versionBtnActive : ""
									}`}
									onClick={() => setSelectedVersion(rel.version)}
								>
									{rel.version}
									<ChevronRight size={13} />
								</button>
							);
						})}
					</div>
				)}

				<div className={styles.body}>
					<ul className={styles.list}>
						{activeRelease.items.map((item) => {
							const meta = CATEGORY_META[item.category];

							return (
								<li key={item.id} className={styles.item}>
									<div className={styles.itemHead}>
										<span className={`${styles.badge} ${meta.className}`}>
											{meta.icon}
											{meta.label}
										</span>

										<strong className={styles.itemTitle}>{item.title}</strong>
									</div>

									{item.description && (
										<p className={styles.itemDesc}>{item.description}</p>
									)}
								</li>
							);
						})}
					</ul>
				</div>

				<div className={styles.footer}>
					<span className={styles.footerHint}>
						Lista aktualizowana ręcznie przy wydaniach.
					</span>

					<button
						type="button"
						className={styles.primaryBtn}
						onClick={handleAcknowledge}
					>
						<CheckCircle2 size={16} />
						Rozumiem
					</button>
				</div>
			</div>
		</div>
	);
};

interface WhatsNewTabButtonProps {
	onClick: () => void;
	versionLabel?: string;
	hasUnread?: boolean;
}

export const WhatsNewTabButton: React.FC<WhatsNewTabButtonProps> = ({
	onClick,
	versionLabel = "Nowości",
	hasUnread = false,
}) => {
	const [isCollapsed, setIsCollapsed] = useState(false);
	const hideTimeoutRef = useRef<number | null>(null);

	useEffect(() => {
		const initialTimer = window.setTimeout(() => {
			setIsCollapsed(true);
		}, 5000);

		return () => {
			window.clearTimeout(initialTimer);

			if (hideTimeoutRef.current !== null) {
				window.clearTimeout(hideTimeoutRef.current);
			}
		};
	}, []);

	const showTab = () => {
		if (hideTimeoutRef.current !== null) {
			window.clearTimeout(hideTimeoutRef.current);
			hideTimeoutRef.current = null;
		}

		setIsCollapsed(false);
	};

	const hideTabAfterDelay = () => {
		if (hideTimeoutRef.current !== null) {
			window.clearTimeout(hideTimeoutRef.current);
		}

		hideTimeoutRef.current = window.setTimeout(() => {
			setIsCollapsed(true);
		}, 300);
	};

	return (
		<>
			<div
				className={styles.floatingCornerTrigger}
				onMouseEnter={showTab}
				onMouseLeave={hideTabAfterDelay}
				aria-hidden="true"
			/>

			<button
				type="button"
				className={`${styles.floatingTab} ${
					isCollapsed ? styles.floatingTabCollapsed : ""
				}`}
				onClick={onClick}
				onMouseEnter={showTab}
				onFocus={showTab}
				onBlur={hideTabAfterDelay}
				onMouseLeave={hideTabAfterDelay}
				aria-label="Otwórz okno co nowego w systemie"
			>
				<span>{versionLabel}</span>
				{hasUnread && <span className={styles.unreadDot} aria-hidden="true" />}
			</button>
		</>
	);
};
