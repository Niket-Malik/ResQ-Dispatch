type TriageAction = {
  label: string;
  description: string;
  nextStatus?: string;
  tab?: "Dispatch" | "History";
  disabled?: boolean;
  requiresReleaseConfirmation?: boolean;
};

/** Keep validation actions separate from the response stages that follow them. */
export function getTriageAction(
  status: string,
  hasAssignment = false,
  canMutate = true,
): TriageAction {
  const nextStatus = (
    {
      NEW: "VALIDATING",
      VALIDATING: "TRIAGED",
      TRIAGED: "PENDING",
      ESCALATED: "VALIDATING",
    } as Record<string, string | undefined>
  )[status];

  if (nextStatus) {
    return {
      label:
        status === "ESCALATED" ? "Restart validation" : "Advance validation",
      description: canMutate
        ? status === "ESCALATED" && hasAssignment
          ? "Restart validation to review this escalated incident. Confirmation releases its current team and reserved resources; a new dispatch approval will be required."
          : "Review the incident information, then advance to the next validation stage."
        : "Only an administrator or dispatcher can advance validation. Sign in with an authorized account to update this incident.",
      nextStatus,
      disabled: !canMutate,
      requiresReleaseConfirmation: status === "ESCALATED" && hasAssignment,
    };
  }
  if (status === "PENDING") {
    return {
      label: "Continue to dispatch",
      description:
        "Validation is complete. This incident is pending dispatch; open Dispatch to generate and review a response plan.",
      tab: "Dispatch",
    };
  }
  if (["ASSIGNED", "EN_ROUTE", "ON_SITE"].includes(status)) {
    return {
      label: "View response progress",
      description:
        "Validation is complete and a team is assigned. Open Dispatch to review the response and update its operational status.",
      tab: "Dispatch",
    };
  }
  if (status === "BLOCKED") {
    return {
      label: "Review blocked incident",
      description:
        "This incident is blocked. Review its history and constraints, then use Dispatch to return it to Pending when the blocker is resolved.",
      tab: "Dispatch",
    };
  }
  return {
    label: "View incident history",
    description: ["COMPLETED", "CANCELLED"].includes(status)
      ? "This incident is closed. Its validation and response actions are available in History."
      : "Review the incident history for its current lifecycle state.",
    tab: "History",
  };
}
