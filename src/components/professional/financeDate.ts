const formatter = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Tunis", hourCycle: "h23", dateStyle: "medium", timeStyle: "short",
});

export function financeDate(value: Date | string) {
  return formatter.format(new Date(value));
}
