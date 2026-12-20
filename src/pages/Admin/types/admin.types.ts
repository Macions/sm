import React from "react";
import {
Users,
UserCog,
Building2,
Briefcase,
Megaphone,
GraduationCap,
} from "lucide-react";
import type { Permission } from "@/utils/permissions";

export interface AdminSectionProps {
isOpen: boolean;
onLoaded: () => void;
canManage?: boolean;
currentUser?: any;
}

export type UserRole = "admin" | "board" | "coordinator" | "member" | "mentor";

export interface SystemLog {
id: string;
user_id: number;
user_name: string;
user_role: string;
action_type:
| "CREATE"
| "UPDATE"
| "DELETE"
| "LOGIN"
| "LOGOUT"
| "APPROVE"
| "REJECT";
category:
| "USER"
| "TEAM"
| "LEAVE"
| "PROJECT"
| "VACANCY"
| "TUTORIAL"
| "SOCIAL_MEDIA"
| "PERMISSION"
| "STRUCTURE"
| "NOTIFICATION"
| "AUTH";
endpoint: string;
method: string;
entity_id: string | null;
entity_name: string | null;
changes: any;
ip_address: string | null;
user_agent: string | null;
status: "success" | "error" | "warning";
error_message: string | null;
created_at: string;
}

export interface ProjectWithoutTasksItem {
id: number | string;
name: string;
}

export interface UnassignedMemberItem {
id: number | string;
first_name: string | null;
last_name: string | null;
email: string | null;
}

export interface InactiveUser {
id: string;
first_name: string;
last_name: string;
email: string;
status: string;
join_date: string | null;
created_at: string;
hasLogin: boolean;
hasOnboarding: boolean;
lastLoginDate?: string | null;
}

export interface LogsResponse {
logs: SystemLog[];
total: number;
page: number;
totalPages: number;
limit: number;
}

export interface Role {
id: string;
name: UserRole;
label: string;
permissions: Permission[];
description: string;
}

export interface TeamMember {
id: string;
user_id: string;
team_id: string;
first_name: string;
last_name: string;
email: string;
functional_role: string;
province: string;
role_in_team: string;
is_leader: boolean;
}

export interface Team {
id: string;
name: string;
description: string;
role: string;
icon: string;
status: string;
parent_id: string | null;
email: string | null;
members: TeamMember[];
created_at: string;
}

export interface AvailableUser {
id: string;
first_name: string;
last_name: string;
email: string;
functional_role: string;
province: string;
team_ids: string[];
}

export interface AttendanceUser {
id: number;
first_name: string;
last_name: string;
fullName: string;
email: string;
attendance_percentage: number | null;
functional_role: string;
team: string;
is_default: boolean;
is_no_data?: boolean;
}

export interface AttendanceRankingData {
topFive: AttendanceUser[];
bottomFive: AttendanceUser[];
topTen?: AttendanceUser[];
bottomTen?: AttendanceUser[];
noDataUsers: AttendanceUser[];
allUsers: AttendanceUser[];
total: number;
hasMore: boolean;
}

export interface BoardMember {
id: number;
role_title: string;
responsibilities: string | null;
order: number;
user: {
id: number;
first_name: string;
last_name: string;
email: string;
phone: string | null;
avatar: string | null;
};
}

export type OnboardingQuestionType =
| "TEXT"
| "TEXTAREA"
| "EMAIL"
| "PHONE"
| "NUMBER"
| "SELECT"
| "MULTISELECT"
| "TAGS"
| "BOOLEAN"
| "DATE_YM";

export interface OnboardingOptionAdmin {
id: number;
questionId: number;
value: string;
label: string;
icon?: string | null;
orderIndex: number;
isActive: boolean;
}

export interface OnboardingQuestionAdmin {
id: number;
sectionId: number;
key: string;
label: string;
placeholder?: string | null;
helpText?: string | null;
type: OnboardingQuestionType;
isRequired: boolean;
maxSelect?: number | null;
orderIndex: number;
isActive: boolean;
options: OnboardingOptionAdmin[];
}

export interface OnboardingSectionAdmin {
id: number;
key: string;
title: string;
description?: string | null;
icon?: string | null;
orderIndex: number;
isActive: boolean;
questions: OnboardingQuestionAdmin[];
}

export type EvaluationQuestionType =
| "TEXT"
| "TEXTAREA"
| "SINGLE_CHOICE"
| "MULTIPLE_CHOICE"
| "NUMBER"
| "BOOLEAN"
| "DATE"
| "SCALE";

export interface EvaluationQuestionOptions {
choices?: string[];
min?: number;
max?: number;
step?: number;
minLabel?: string;
maxLabel?: string;
placeholder?: string;
}

export interface EvaluationQuestionAdmin {
id: number;
survey_id: number;
prompt: string;
help_text?: string | null;
type: EvaluationQuestionType;
options?: EvaluationQuestionOptions | string | null;
is_required: boolean;
is_active: boolean;
sort_order: number;
}

export interface EvaluationSurveyAdmin {
id: number;
slug: string;
title: string;
description?: string | null;
is_active: boolean;
starts_at: string;
ends_at: string;
allow_skip: boolean;
max_skips: number | null;
skip_snooze_mins: number;
questions: EvaluationQuestionAdmin[];
}

export type FollowupAnswerType = "TEXT" | "NUMBER" | "SINGLE_CHOICE" | "MULTI_CHOICE";
export type FollowupAudienceType = "ALL" | "USER" | "TEAM";

export interface FollowupQuestionAdmin {
id: number;
title: string;
body: string;
answer_type: FollowupAnswerType;
options: string[];
audience_type: FollowupAudienceType;
audience_value: string | null;
batch_key: string | null;
batch_order: number;
is_required: boolean;
is_active: boolean;
snooze_minutes: number;
expires_at: string | null;
created_at: string;
stats?: {
answeredCount: number;
snoozedCount: number;
pendingCount: number;
audienceTotal: number;
};
}

export interface FollowupResponseEntry {
id: number;
userId: number;
fullName: string;
email: string;
status: "ANSWERED" | "SNOOZED" | "PENDING";
answerText: string | null;
answeredAt: string | null;
snoozedUntil: string | null;
skipCount: number;
}

export interface FollowupResponsesPayload {
summary: {
audienceTotal: number;
answeredCount: number;
snoozedCount: number;
pendingCount: number;
};
items: FollowupResponseEntry[];
total: number;
page: number;
totalPages: number;
}

export const ROLE_LABELS: Record<UserRole, string> = {
admin: "Administrator główny",
board: "Zarząd",
coordinator: "Koordynator",
member: "Członek",
mentor: "Mentor",
};

export const ICON_OPTIONS = [
{ value: "Users", label: "Użytkownicy", icon: Users },
{ value: "UserCog", label: "Ustawienia użytkownika", icon: UserCog },
{ value: "Building2", label: "Budynki", icon: Building2 },
{ value: "Briefcase", label: "Teczka", icon: Briefcase },
{ value: "Megaphone", label: "Megafon", icon: Megaphone },
{ value: "GraduationCap", label: "Czapka", icon: GraduationCap },
];

export const QUESTION_TYPES: OnboardingQuestionType[] = [
"TEXT",
"TEXTAREA",
"EMAIL",
"PHONE",
"NUMBER",
"SELECT",
"MULTISELECT",
"TAGS",
"BOOLEAN",
"DATE_YM",
];

export const EVALUATION_QUESTION_TYPES: EvaluationQuestionType[] = [
"TEXT",
"TEXTAREA",
"SINGLE_CHOICE",
"MULTIPLE_CHOICE",
"NUMBER",
"BOOLEAN",
"DATE",
"SCALE",
];

export const parseEvaluationOptions = (
raw: EvaluationQuestionOptions | string | null | undefined,
): EvaluationQuestionOptions => {
if (!raw) return {};
if (typeof raw === "object") return raw;
try {
const parsed = JSON.parse(raw);
if (Array.isArray(parsed)) return { choices: parsed.map(String) };
return parsed && typeof parsed === "object" ? parsed : {};
} catch {
return {};
}
};

export const CATEGORY_COLORS: Record<string, string> = {
"Social Media": "#1d4ed8",
Sprzęt: "#059669",
Platformy: "#7c3aed",
Narzędzia: "#d97706",
Systemy: "#dc2626",
Marketing: "#ec4899",
Programowanie: "#2563eb",
Inne: "#6b7280",
};

export const ACCESS_OPTIONS = [
{ label: "Instagram", category: "Social Media" },
{ label: "Facebook", category: "Social Media" },
{ label: "Twitter / X", category: "Social Media" },
{ label: "LinkedIn", category: "Social Media" },
{ label: "YouTube", category: "Social Media" },
{ label: "TikTok", category: "Social Media" },
{ label: "Discord", category: "Social Media" },
{ label: "WhatsApp", category: "Social Media" },
{ label: "Telegram", category: "Social Media" },
{ label: "Messenger", category: "Social Media" },
{ label: "Snapchat", category: "Social Media" },
{ label: "Pinterest", category: "Social Media" },
{ label: "Reddit", category: "Social Media" },
{ label: "Twitch", category: "Social Media" },
{ label: "Mikrofon", category: "Sprzęt" },
{ label: "Mikrofon bezprzewodowy", category: "Sprzęt" },
{ label: "Kamera", category: "Sprzęt" },
{ label: "Kamera 4K", category: "Sprzęt" },
{ label: "Aparat fotograficzny", category: "Sprzęt" },
{ label: "Statyw", category: "Sprzęt" },
{ label: "Statyw z głowicą", category: "Sprzęt" },
{ label: "Oświetlenie LED", category: "Sprzęt" },
{ label: "Oświetlenie studyjne", category: "Sprzęt" },
{ label: "Green screen", category: "Sprzęt" },
{ label: "Laptop", category: "Sprzęt" },
{ label: "Tablet", category: "Sprzęt" },
{ label: "Gimbal", category: "Sprzęt" },
{ label: "Gimbal do telefonu", category: "Sprzęt" },
{ label: "Słuchawki", category: "Sprzęt" },
{ label: "Słuchawki studyjne", category: "Sprzęt" },
{ label: "Monitor", category: "Sprzęt" },
{ label: "Drukarka", category: "Sprzęt" },
{ label: "Skaner", category: "Sprzęt" },
{ label: "Slack", category: "Platformy" },
{ label: "Teams", category: "Platformy" },
{ label: "Zoom", category: "Platformy" },
{ label: "Google Meet", category: "Platformy" },
{ label: "Asana", category: "Narzędzia" },
{ label: "Trello", category: "Narzędzia" },
{ label: "Jira", category: "Narzędzia" },
{ label: "ClickUp", category: "Narzędzia" },
{ label: "Monday.com", category: "Narzędzia" },
{ label: "Notion", category: "Narzędzia" },
{ label: "Miro", category: "Narzędzia" },
{ label: "Figma", category: "Narzędzia" },
{ label: "Google Drive", category: "Systemy" },
{ label: "Dropbox", category: "Systemy" },
{ label: "OneDrive", category: "Systemy" },
{ label: "SharePoint", category: "Systemy" },
{ label: "CRM", category: "Systemy" },
{ label: "ERP", category: "Systemy" },
{ label: "Mailchimp", category: "Marketing" },
{ label: "Canva", category: "Marketing" },
{ label: "Adobe Creative Cloud", category: "Marketing" },
{ label: "Buffer", category: "Marketing" },
{ label: "Hootsuite", category: "Marketing" },
{ label: "Sendinblue", category: "Marketing" },
{ label: "GitHub", category: "Programowanie" },
{ label: "GitLab", category: "Programowanie" },
{ label: "Bitbucket", category: "Programowanie" },
{ label: "VS Code", category: "Programowanie" },
{ label: "IntelliJ", category: "Programowanie" },
{ label: "Postman", category: "Programowanie" },
{ label: "Klucze do biura", category: "Inne" },
{ label: "Karta dostępu", category: "Inne" },
{ label: "Parking", category: "Inne" },
{ label: "Magazyn", category: "Inne" },
];
