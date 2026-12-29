export const EVENT_TYPES = [
  "Wedding",
  "Reception",
  "Birthday",
  "Engagement",
  "Naming Ceremony",
  "Corporate Event",
] as const;

export type EventTypeOption = (typeof EVENT_TYPES)[number];

export type RequestSchemaEventType =
  | "Wedding"
  | "Reception"
  | "Birthday"
  | "Engagement"
  | "Naming Ceremony"
  | "Corporate";

export const EVENT_TYPE_MAP: Record<EventTypeOption, RequestSchemaEventType> = {
  Wedding: "Wedding",
  Reception: "Reception",
  Birthday: "Birthday",
  Engagement: "Engagement",
  "Naming Ceremony": "Naming Ceremony",
  "Corporate Event": "Corporate",
};
