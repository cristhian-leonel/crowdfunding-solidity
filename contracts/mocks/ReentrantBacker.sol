// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Crowdfunding} from "../Crowdfunding.sol";

/// @dev Solo para tests: intenta cobrar varios reembolsos reentrando en refund()
contract ReentrantBacker {
    Crowdfunding private immutable campaign;
    uint256 public reentryAttempts;

    constructor(Crowdfunding target) {
        campaign = target;
    }

    function contribute() external payable {
        campaign.contribute{value: msg.value}();
    }

    function attack() external {
        campaign.refund();
    }

    receive() external payable {
        reentryAttempts++;
        // Se ignora el fallo para que el reembolso original no se revierta
        try campaign.refund() {} catch {}
    }
}
