// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Crowdfunding} from "./Crowdfunding.sol";

/// @title CrowdfundingFactory
/// @notice Crea campañas de crowdfunding independientes y lleva un registro de ellas.
///         La factory nunca custodia fondos ni tiene permisos sobre las campañas.
contract CrowdfundingFactory {
    // ---------- Estado ----------
    Crowdfunding[] private _campaigns;
    mapping(address => Crowdfunding[]) private _campaignsByOwner;

    /// @notice Indica si una dirección es una campaña creada por esta factory
    mapping(address => bool) public isCampaign;

    // ---------- Eventos ----------
    event CampaignCreated(
        address indexed campaign,
        address indexed owner,
        string title,
        uint256 goal,
        uint256 deadline,
        uint256 minContribution
    );

    /// @notice Crea una campaña cuyo owner es quien llama a esta función
    /// @param title Título público de la campaña (de 1 a 100 bytes)
    /// @param goalWei Meta de la campaña en wei
    /// @param durationSeconds Duración de la campaña en segundos
    /// @param minContributionWei Aporte mínimo aceptado en wei (0 = sin mínimo)
    /// @return campaign Campaña recién desplegada
    function createCampaign(
        string calldata title,
        uint256 goalWei,
        uint256 durationSeconds,
        uint256 minContributionWei
    ) external returns (Crowdfunding campaign) {
        // Los parámetros se validan en el constructor de Crowdfunding
        campaign = new Crowdfunding(msg.sender, title, goalWei, durationSeconds, minContributionWei);

        _campaigns.push(campaign);
        _campaignsByOwner[msg.sender].push(campaign);
        isCampaign[address(campaign)] = true;

        emit CampaignCreated(
            address(campaign),
            msg.sender,
            title,
            goalWei,
            campaign.deadline(),
            minContributionWei
        );
    }

    /// @notice Cantidad total de campañas creadas
    function campaignCount() external view returns (uint256) {
        return _campaigns.length;
    }

    /// @notice Cantidad de campañas creadas por una dirección
    function campaignCountByOwner(address owner) external view returns (uint256) {
        return _campaignsByOwner[owner].length;
    }

    /// @notice Campañas en orden de creación, paginadas
    /// @param offset Índice de la primera campaña
    /// @param limit Cantidad máxima de campañas a devolver
    function getCampaigns(uint256 offset, uint256 limit) external view returns (Crowdfunding[] memory) {
        return _paginate(_campaigns, offset, limit);
    }

    /// @notice Campañas de una dirección en orden de creación, paginadas
    function getCampaignsByOwner(
        address owner,
        uint256 offset,
        uint256 limit
    ) external view returns (Crowdfunding[] memory) {
        return _paginate(_campaignsByOwner[owner], offset, limit);
    }

    /// @dev Devuelve un arreglo vacío si `offset` está fuera de rango
    function _paginate(
        Crowdfunding[] storage list,
        uint256 offset,
        uint256 limit
    ) private view returns (Crowdfunding[] memory page) {
        uint256 total = list.length;
        if (offset >= total) return page;

        // Comparar con lo restante evita el overflow de `offset + limit`
        uint256 remaining = total - offset;
        uint256 size = limit < remaining ? limit : remaining;

        page = new Crowdfunding[](size);
        for (uint256 i = 0; i < size; i++) {
            page[i] = list[offset + i];
        }
    }
}
