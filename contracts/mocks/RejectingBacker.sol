// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Crowdfunding} from "../Crowdfunding.sol";

/// @dev Solo para tests: aporta a una campaña pero no puede recibir ETH
contract RejectingBacker {
    Crowdfunding private immutable campaign;

    constructor(Crowdfunding target) {
        campaign = target;
    }

    function contribute() external payable {
        campaign.contribute{value: msg.value}();
    }

    function refund() external {
        campaign.refund();
    }
}
