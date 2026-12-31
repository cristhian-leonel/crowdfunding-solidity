// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Crowdfunding
/// @notice Campaña de financiamiento colectivo con meta y fecha límite.
///         Si se alcanza la meta, el creador retira los fondos.
///         Si no se alcanza, o el creador no retira a tiempo, cada aportante recupera su dinero.
contract Crowdfunding {
    // ---------- Errores personalizados (más baratos en gas que strings) ----------
    error InvalidOwner();
    error InvalidRecipient();
    error EmptyTitle();
    error TitleTooLong();
    error GoalMustBePositive();
    error DurationMustBePositive();
    error DurationTooLong();
    error CampaignEnded();
    error CampaignNotEnded();
    error ZeroContribution();
    error NotOwner();
    error GoalNotReached();
    error GoalReached();
    error AlreadyWithdrawn();
    error NothingToRefund();
    error TransferFailed();
    error CampaignCancelled();
    error BelowMinContribution();
    error MinContributionTooHigh();
    error GoalAlreadyReached();
    error WithdrawalPeriodEnded();

    // ---------- Estado ----------
    /// @notice Duración máxima: evita que los aportes queden bloqueados indefinidamente
    uint256 public constant MAX_DURATION = 365 days;

    /// @notice Plazo del creador para retirar tras la fecha límite; luego los aportantes pueden recuperar su dinero
    uint256 public constant WITHDRAWAL_PERIOD = 30 days;

    /// @notice Tamaño máximo del título en bytes (UTF-8: una tilde ocupa 2 y un emoji 4 o más)
    uint256 public constant MAX_TITLE_BYTES = 100;

    /// @notice Título de la campaña; no cambia tras crearla (un string no puede ser immutable)
    string public title;

    address public immutable owner;
    uint256 public immutable goal;
    uint256 public immutable deadline;
    /// @notice Momento a partir del cual el creador ya no puede retirar
    uint256 public immutable withdrawalDeadline;
    uint256 public immutable minContribution;

    uint256 public totalRaised;
    bool public withdrawn;
    bool public cancelled;

    mapping(address => uint256) public contributions;

    // ---------- Eventos ----------
    event Contributed(address indexed contributor, uint256 amount);
    event Withdrawn(address indexed owner, address indexed to, uint256 amount);
    event Refunded(address indexed contributor, uint256 amount);
    event Cancelled(address indexed owner);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /// @param campaignOwner Creador de la campaña (explícito porque, desde la factory, msg.sender es la factory)
    /// @param campaignTitle Título público de la campaña (de 1 a MAX_TITLE_BYTES bytes)
    /// @param goalWei Meta de la campaña en wei
    /// @param durationSeconds Duración de la campaña en segundos (máximo MAX_DURATION)
    /// @param minContributionWei Aporte mínimo aceptado en wei (0 = sin mínimo)
    constructor(
        address campaignOwner,
        string memory campaignTitle,
        uint256 goalWei,
        uint256 durationSeconds,
        uint256 minContributionWei
    ) {
        if (campaignOwner == address(0)) revert InvalidOwner();
        if (bytes(campaignTitle).length == 0) revert EmptyTitle();
        if (bytes(campaignTitle).length > MAX_TITLE_BYTES) revert TitleTooLong();
        if (goalWei == 0) revert GoalMustBePositive();
        if (durationSeconds == 0) revert DurationMustBePositive();
        if (durationSeconds > MAX_DURATION) revert DurationTooLong();
        // Un mínimo mayor que la meta no tendría sentido
        if (minContributionWei > goalWei) revert MinContributionTooHigh();

        owner = campaignOwner;
        title = campaignTitle;
        goal = goalWei;
        deadline = block.timestamp + durationSeconds;
        withdrawalDeadline = block.timestamp + durationSeconds + WITHDRAWAL_PERIOD;
        minContribution = minContributionWei;
    }

    /// @notice Aportar ETH a la campaña mientras esté activa
    function contribute() external payable {
        if (cancelled) revert CampaignCancelled();
        if (block.timestamp >= deadline) revert CampaignEnded();
        if (msg.value == 0) revert ZeroContribution();
        if (msg.value < minContribution) revert BelowMinContribution();
        // Una vez alcanzada la meta no se aceptan más aportes.
        // El aporte que cruza la meta sí se acepta completo (puede sobrepasarla).
        if (totalRaised >= goal) revert GoalAlreadyReached();

        contributions[msg.sender] += msg.value;
        totalRaised += msg.value;

        emit Contributed(msg.sender, msg.value);
    }

    /// @notice El creador retira los fondos si se alcanzó la meta, antes de withdrawalDeadline
    /// @param to Destino de los fondos (permite retirar aunque el owner sea un contrato que no recibe ETH)
    function withdraw(address payable to) external onlyOwner {
        if (to == address(0)) revert InvalidRecipient();
        if (cancelled) revert CampaignCancelled();
        if (block.timestamp < deadline) revert CampaignNotEnded();
        if (totalRaised < goal) revert GoalNotReached();
        if (withdrawn) revert AlreadyWithdrawn();
        // Desde aquí solo se permiten reembolsos: retiro y reembolso nunca coinciden
        if (block.timestamp >= withdrawalDeadline) revert WithdrawalPeriodEnded();

        // Checks-Effects-Interactions: se actualiza el estado antes de transferir
        withdrawn = true;
        uint256 amount = address(this).balance;

        (bool success, ) = to.call{value: amount}("");
        if (!success) revert TransferFailed();

        emit Withdrawn(owner, to, amount);
    }

    /// @notice El creador cancela la campaña antes de la fecha límite.
    ///         Los aportantes pueden pedir reembolso de inmediato.
    function cancel() external onlyOwner {
        if (cancelled) revert CampaignCancelled();
        if (block.timestamp >= deadline) revert CampaignEnded();

        cancelled = true;

        emit Cancelled(owner);
    }

    /// @notice Cada aportante recupera su dinero si no se alcanzó la meta,
    ///         si la campaña fue cancelada o si el creador no retiró a tiempo
    function refund() external {
        // Si la campaña fue cancelada, el reembolso se permite sin esperar la fecha límite
        if (!cancelled) {
            if (block.timestamp < deadline) revert CampaignNotEnded();
            if (withdrawn) revert AlreadyWithdrawn();
            // Con la meta alcanzada, solo hay reembolso si venció el plazo de retiro
            if (totalRaised >= goal && block.timestamp < withdrawalDeadline) revert GoalReached();
        }

        uint256 amount = contributions[msg.sender];
        if (amount == 0) revert NothingToRefund();

        // Se pone en cero antes de transferir para evitar reentrancy
        contributions[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        if (!success) revert TransferFailed();

        emit Refunded(msg.sender, amount);
    }

    /// @notice Segundos restantes de la campaña (0 si ya terminó o fue cancelada)
    function timeLeft() external view returns (uint256) {
        if (cancelled || block.timestamp >= deadline) return 0;
        return deadline - block.timestamp;
    }
}
