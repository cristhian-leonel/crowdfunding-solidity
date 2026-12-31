// Los errores permiten traducir un revert a un mensaje claro.
// La factory también los necesita: propaga los del constructor de Crowdfunding.
const ERRORS = [
  "error InvalidOwner()",
  "error InvalidRecipient()",
  "error EmptyTitle()",
  "error TitleTooLong()",
  "error GoalMustBePositive()",
  "error DurationMustBePositive()",
  "error DurationTooLong()",
  "error CampaignEnded()",
  "error CampaignNotEnded()",
  "error ZeroContribution()",
  "error NotOwner()",
  "error GoalNotReached()",
  "error GoalReached()",
  "error AlreadyWithdrawn()",
  "error NothingToRefund()",
  "error TransferFailed()",
  "error CampaignCancelled()",
  "error BelowMinContribution()",
  "error MinContributionTooHigh()",
  "error GoalAlreadyReached()",
  "error WithdrawalPeriodEnded()",
];

export const CAMPAIGN_ABI = [
  "function title() view returns (string)",
  "function owner() view returns (address)",
  "function goal() view returns (uint256)",
  "function deadline() view returns (uint256)",
  "function withdrawalDeadline() view returns (uint256)",
  "function minContribution() view returns (uint256)",
  "function totalRaised() view returns (uint256)",
  "function withdrawn() view returns (bool)",
  "function cancelled() view returns (bool)",
  "function contributions(address) view returns (uint256)",
  "function contribute() payable",
  "function withdraw(address to)",
  "function cancel()",
  "function refund()",
  ...ERRORS,
];

export const FACTORY_ABI = [
  "function createCampaign(string title, uint256 goalWei, uint256 durationSeconds, uint256 minContributionWei) returns (address)",
  "function campaignCount() view returns (uint256)",
  "function campaignCountByOwner(address owner) view returns (uint256)",
  "function getCampaigns(uint256 offset, uint256 limit) view returns (address[])",
  "function getCampaignsByOwner(address owner, uint256 offset, uint256 limit) view returns (address[])",
  ...ERRORS,
];
