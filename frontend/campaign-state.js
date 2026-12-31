// Reglas de Crowdfunding.sol replicadas para saber qué mostrar.
// Solo afectan a la interfaz: quien autoriza cada operación es el contrato.

/**
 * @param c   datos de la campaña (cantidades y fechas como bigint)
 * @param now tiempo actual en segundos (bigint)
 */
export function campaignStatus(c, now) {
  if (c.cancelled) return "cancelled";
  if (c.withdrawn) return "withdrawn";
  const funded = c.totalRaised >= c.goal;
  if (now < c.deadline) return funded ? "funded" : "active";
  if (!funded) return "failed";
  return now < c.withdrawalDeadline ? "withdrawable" : "expired";
}

/**
 * Operaciones que el contrato aceptaría ahora
 * @param user { isOwner: boolean, contribution: bigint }
 */
export function allowedActions(c, user, now) {
  const status = campaignStatus(c, now);
  return {
    contribute: status === "active",
    cancel: user.isOwner && ["active", "funded"].includes(status),
    withdraw: user.isOwner && status === "withdrawable",
    refund: user.contribution > 0n && ["cancelled", "failed", "expired"].includes(status),
  };
}
