// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// File: contracts/test/PledgeVault.t.sol
// Self-contained: the mock tokens used by the tests are defined at the top
// of this file, so no other test files are needed.

import {Test} from "forge-std/Test.sol";
import {PledgeVault} from "../src/PledgeVault.sol";

/// @dev Test-only ERC-20 with optional fee-on-transfer behaviour.
contract MockERC20 {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    uint256 public feeBps;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory name_, string memory symbol_, uint8 decimals_) {
        name = name_;
        symbol = symbol_;
        decimals = decimals_;
    }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function setFeeBps(uint256 bps) external {
        feeBps = bps;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _beforeTransfer();
        _move(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        _beforeTransfer();
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        uint256 fee = (amount * feeBps) / 10_000;
        balanceOf[to] += amount - fee;
        totalSupply -= fee; // fee is burned
    }

    function _beforeTransfer() internal virtual {}
}

/// @dev Malicious token: on the next transfer it calls back into a target
///      contract and records whether that re-entrant call succeeded.
contract ReentrantToken is MockERC20 {
    address public attackTarget;
    bytes public attackData;
    bool public attackFired;
    bool public attackSucceeded;
    bytes public attackReturn;

    constructor(string memory n, string memory s, uint8 d) MockERC20(n, s, d) {}

    function arm(address target_, bytes calldata data_) external {
        attackTarget = target_;
        attackData = data_;
        attackFired = false;
    }

    function _beforeTransfer() internal override {
        if (attackTarget != address(0)) {
            address t = attackTarget;
            attackTarget = address(0); // fire once
            attackFired = true;
            (bool ok, bytes memory ret) = t.call(attackData);
            attackSucceeded = ok;
            attackReturn = ret;
        }
    }
}

contract PledgeVaultTest is Test {
    event CampaignCreated(address indexed creator, address indexed token, uint256 target, uint256 deadline);
    event Contributed(address indexed contributor, uint256 amount, uint256 totalRaised);
    event FundsClaimed(address indexed creator, uint256 amount);
    event Refunded(address indexed contributor, uint256 amount);

    uint256 constant TARGET = 1_000e6; // 1,000 tUSD8 (6 decimals)
    uint256 constant START_BALANCE = 10_000e6;

    MockERC20 token;
    PledgeVault vault;
    uint256 deadline;

    address creator = makeAddr("creator");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol"); // has tokens but never approves

    function setUp() public {
        token = new MockERC20("Test USD8", "tUSD8", 6);
        deadline = block.timestamp + 7 days;
        vault = new PledgeVault(address(token), creator, TARGET, deadline);

        address[2] memory users = [alice, bob];
        for (uint256 i; i < users.length; i++) {
            token.mint(users[i], START_BALANCE);
            vm.prank(users[i]);
            token.approve(address(vault), type(uint256).max);
        }
        token.mint(carol, START_BALANCE);
    }

    function _fund(address who, uint256 amount) internal {
        vm.prank(who);
        vault.contribute(amount);
    }

    // ------------------------------------------------------- construction
    function test_constructorStoresParameters() public view {
        assertEq(vault.token(), address(token));
        assertEq(vault.creator(), creator);
        assertEq(vault.target(), TARGET);
        assertEq(vault.deadline(), deadline);
        assertEq(vault.totalRaised(), 0);
        assertFalse(vault.fundsClaimed());
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Active));
    }

    function test_constructorEmitsEvent() public {
        vm.expectEmit(true, true, false, true);
        emit CampaignCreated(creator, address(token), TARGET, deadline);
        new PledgeVault(address(token), creator, TARGET, deadline);
    }

    function test_constructorRejectsZeroToken() public {
        vm.expectRevert(PledgeVault.InvalidToken.selector);
        new PledgeVault(address(0), creator, TARGET, deadline);
    }

    function test_constructorRejectsNonContractToken() public {
        vm.expectRevert(PledgeVault.InvalidToken.selector);
        new PledgeVault(alice, creator, TARGET, deadline);
    }

    function test_constructorRejectsZeroCreator() public {
        vm.expectRevert(PledgeVault.InvalidCreator.selector);
        new PledgeVault(address(token), address(0), TARGET, deadline);
    }

    function test_constructorRejectsZeroTarget() public {
        vm.expectRevert(PledgeVault.InvalidTarget.selector);
        new PledgeVault(address(token), creator, 0, deadline);
    }

    function test_constructorRejectsDeadlineEqualToNow() public {
        vm.expectRevert(PledgeVault.InvalidDeadline.selector);
        new PledgeVault(address(token), creator, TARGET, block.timestamp);
    }

    function test_constructorRejectsDeadlineInPast() public {
        vm.warp(1_000_000);
        vm.expectRevert(PledgeVault.InvalidDeadline.selector);
        new PledgeVault(address(token), creator, TARGET, block.timestamp - 1);
    }

    function test_constructorRejectsZeroDeadline() public {
        vm.expectRevert(PledgeVault.InvalidDeadline.selector);
        new PledgeVault(address(token), creator, TARGET, 0);
    }

    // ------------------------------------------------------ contributions
    function test_contributeRecordsAndTransfers() public {
        vm.expectEmit(true, false, false, true);
        emit Contributed(alice, 300e6, 300e6);
        _fund(alice, 300e6);

        assertEq(vault.contributions(alice), 300e6);
        assertEq(vault.totalRaised(), 300e6);
        assertEq(token.balanceOf(address(vault)), 300e6);
        assertEq(token.balanceOf(alice), START_BALANCE - 300e6);
    }

    function test_multipleContributionsAccumulate() public {
        _fund(alice, 100e6);
        _fund(alice, 50e6);
        _fund(bob, 25e6);
        assertEq(vault.contributions(alice), 150e6);
        assertEq(vault.contributions(bob), 25e6);
        assertEq(vault.totalRaised(), 175e6);
        assertEq(token.balanceOf(address(vault)), 175e6);
    }

    function test_contributeZeroReverts() public {
        vm.prank(alice);
        vm.expectRevert(PledgeVault.ZeroAmount.selector);
        vault.contribute(0);
        assertEq(vault.totalRaised(), 0);
    }

    function test_contributeWithoutApprovalReverts() public {
        vm.prank(carol);
        vm.expectRevert(PledgeVault.TransferFailed.selector);
        vault.contribute(10e6);
    }

    function test_contributeMoreThanBalanceReverts() public {
        vm.prank(alice);
        vm.expectRevert(PledgeVault.TransferFailed.selector);
        vault.contribute(START_BALANCE + 1);
    }

    function test_contributeAtDeadlineReverts() public {
        vm.warp(deadline);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.CampaignEnded.selector);
        vault.contribute(10e6);
    }

    function test_contributeAfterDeadlineReverts() public {
        vm.warp(deadline + 1 days);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.CampaignEnded.selector);
        vault.contribute(10e6);
    }

    function test_contributeOneSecondBeforeDeadlineSucceeds() public {
        vm.warp(deadline - 1);
        _fund(alice, 10e6);
        assertEq(vault.totalRaised(), 10e6);
    }

    function test_feeOnTransferRecordsActualReceived() public {
        token.setFeeBps(100); // 1%
        _fund(alice, 1_000e6);
        assertEq(vault.contributions(alice), 990e6);
        assertEq(vault.totalRaised(), 990e6);
        assertEq(token.balanceOf(address(vault)), 990e6);
    }

    function test_feeOnTransferCanPreventReachingTarget() public {
        token.setFeeBps(100); // 1%
        _fund(alice, TARGET); // only 990e6 arrives
        vm.warp(deadline);
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Failed));
        vm.prank(creator);
        vm.expectRevert(PledgeVault.TargetNotReached.selector);
        vault.claimFunds();
    }

    // --------------------------------------------------- successful path
    function test_stateIsActiveBeforeDeadline() public {
        _fund(alice, TARGET);
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Active));
    }

    function test_creatorClaimsAfterSuccessfulCampaign() public {
        _fund(alice, 600e6);
        _fund(bob, 400e6); // exactly the target
        vm.warp(deadline);
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Successful));

        vm.expectEmit(true, false, false, true);
        emit FundsClaimed(creator, 1_000e6);
        vm.prank(creator);
        vault.claimFunds();

        assertEq(token.balanceOf(creator), 1_000e6);
        assertEq(token.balanceOf(address(vault)), 0);
        assertTrue(vault.fundsClaimed());
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Withdrawn));
    }

    function test_overfundedCampaignPaysCreatorEverything() public {
        _fund(alice, 900e6);
        _fund(bob, 600e6);
        vm.warp(deadline);
        vm.prank(creator);
        vault.claimFunds();
        assertEq(token.balanceOf(creator), 1_500e6);
        assertEq(token.balanceOf(address(vault)), 0);
    }

    function test_creatorCanClaimLongAfterDeadline() public {
        _fund(alice, TARGET);
        vm.warp(deadline + 365 days);
        vm.prank(creator);
        vault.claimFunds();
        assertEq(token.balanceOf(creator), TARGET);
    }

    function test_creatorCannotClaimBeforeDeadlineEvenIfTargetMet() public {
        _fund(alice, TARGET);
        vm.prank(creator);
        vm.expectRevert(PledgeVault.CampaignActive.selector);
        vault.claimFunds();
    }

    function test_creatorCannotClaimTwice() public {
        _fund(alice, TARGET);
        vm.warp(deadline);
        vm.startPrank(creator);
        vault.claimFunds();
        vm.expectRevert(PledgeVault.AlreadyClaimed.selector);
        vault.claimFunds();
        vm.stopPrank();
        assertEq(token.balanceOf(creator), TARGET);
    }

    function test_nonCreatorCannotClaim() public {
        _fund(alice, TARGET);
        vm.warp(deadline);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.NotCreator.selector);
        vault.claimFunds();
        assertEq(token.balanceOf(address(vault)), TARGET);
    }

    function test_refundBlockedWhenCampaignSucceeded() public {
        _fund(alice, TARGET);
        vm.warp(deadline);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.TargetReached.selector);
        vault.refund();
    }

    function test_refundBlockedAfterCreatorClaimed() public {
        _fund(alice, TARGET);
        vm.warp(deadline);
        vm.prank(creator);
        vault.claimFunds();
        vm.prank(alice);
        vm.expectRevert(PledgeVault.TargetReached.selector);
        vault.refund();
    }

    // ----------------------------------------------------- failed path
    function test_creatorCannotWithdrawFromFailedCampaign() public {
        _fund(alice, TARGET - 1);
        vm.warp(deadline);
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Failed));
        vm.prank(creator);
        vm.expectRevert(PledgeVault.TargetNotReached.selector);
        vault.claimFunds();
        assertEq(token.balanceOf(address(vault)), TARGET - 1);
        assertEq(token.balanceOf(creator), 0);
    }

    function test_creatorCannotWithdrawFromCampaignWithNoContributions() public {
        vm.warp(deadline);
        vm.prank(creator);
        vm.expectRevert(PledgeVault.TargetNotReached.selector);
        vault.claimFunds();
    }

    function test_contributorsRefundIndividually() public {
        _fund(alice, 300e6);
        _fund(bob, 200e6);
        vm.warp(deadline);

        vm.expectEmit(true, false, false, true);
        emit Refunded(alice, 300e6);
        vm.prank(alice);
        vault.refund();
        assertEq(token.balanceOf(alice), START_BALANCE);
        assertEq(token.balanceOf(address(vault)), 200e6); // bob's funds untouched
        assertEq(vault.contributions(alice), 0);

        vm.prank(bob);
        vault.refund();
        assertEq(token.balanceOf(bob), START_BALANCE);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.contributions(bob), 0);
    }

    function test_refundRefundsAllOfMultipleContributions() public {
        _fund(alice, 100e6);
        _fund(alice, 50e6);
        vm.warp(deadline);
        vm.prank(alice);
        vault.refund();
        assertEq(token.balanceOf(alice), START_BALANCE);
    }

    function test_refundTwiceReverts() public {
        _fund(alice, 300e6);
        _fund(bob, 200e6);
        vm.warp(deadline);
        vm.startPrank(alice);
        vault.refund();
        vm.expectRevert(PledgeVault.NothingToRefund.selector);
        vault.refund();
        vm.stopPrank();
        // bob's money was not drained by alice's duplicate attempt
        assertEq(token.balanceOf(address(vault)), 200e6);
    }

    function test_refundBeforeDeadlineReverts() public {
        _fund(alice, 100e6);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.CampaignActive.selector);
        vault.refund();
    }

    function test_refundAtDeadlineSucceedsWhenTargetMissed() public {
        _fund(alice, 100e6);
        vm.warp(deadline); // boundary: refunds open exactly at the deadline
        vm.prank(alice);
        vault.refund();
        assertEq(token.balanceOf(alice), START_BALANCE);
    }

    function test_refundByNonContributorReverts() public {
        _fund(alice, 100e6);
        vm.warp(deadline);
        vm.prank(bob);
        vm.expectRevert(PledgeVault.NothingToRefund.selector);
        vault.refund();
    }

    function test_noContributionsAfterDeadlineEvenDuringRefunds() public {
        _fund(alice, 100e6);
        vm.warp(deadline);
        vm.prank(bob);
        vm.expectRevert(PledgeVault.CampaignEnded.selector);
        vault.contribute(900e6); // cannot rescue the campaign late
    }

    function test_failedCampaignStateIsFailed() public {
        _fund(alice, 100e6);
        vm.warp(deadline);
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Failed));
    }

    // ------------------------------------------------- security edge cases
    function test_directTokenTransferDoesNotCountAsContribution() public {
        _fund(alice, 100e6);
        vm.prank(carol);
        token.transfer(address(vault), 5_000e6); // donation outside contribute()

        assertEq(vault.totalRaised(), 100e6);
        assertEq(vault.contributions(carol), 0);

        vm.warp(deadline);
        // Direct transfers cannot push a failed campaign over the target.
        assertEq(uint8(vault.state()), uint8(PledgeVault.State.Failed));
        vm.prank(creator);
        vm.expectRevert(PledgeVault.TargetNotReached.selector);
        vault.claimFunds();

        // Alice still gets exactly her own contribution back.
        vm.prank(alice);
        vault.refund();
        assertEq(token.balanceOf(alice), START_BALANCE);
    }

    function test_directTokenTransferDoesNotInflateCreatorPayout() public {
        _fund(alice, TARGET);
        vm.prank(carol);
        token.transfer(address(vault), 500e6);
        vm.warp(deadline);
        vm.prank(creator);
        vault.claimFunds();
        // Creator receives only recorded contributions, not stray tokens.
        assertEq(token.balanceOf(creator), TARGET);
    }

    function test_contributorCannotClaimCreatorFunds() public {
        _fund(alice, TARGET);
        vm.warp(deadline);
        vm.prank(alice);
        vm.expectRevert(PledgeVault.NotCreator.selector);
        vault.claimFunds();
    }

    function test_creatorCanAlsoBeContributorButFollowsSameRules() public {
        token.mint(creator, 100e6);
        vm.prank(creator);
        token.approve(address(vault), type(uint256).max);
        _fund(creator, 100e6);
        vm.warp(deadline);

        // Failed campaign: creator can only refund, not claim.
        vm.startPrank(creator);
        vm.expectRevert(PledgeVault.TargetNotReached.selector);
        vault.claimFunds();
        vault.refund();
        vm.stopPrank();
        assertEq(token.balanceOf(creator), 100e6);
    }

    function _reentrantSetup() internal returns (ReentrantToken rt, PledgeVault v) {
        rt = new ReentrantToken("Evil", "EVL", 6);
        v = new PledgeVault(address(rt), creator, TARGET, block.timestamp + 7 days);
        rt.mint(alice, START_BALANCE);
        vm.prank(alice);
        rt.approve(address(v), type(uint256).max);
    }

    function test_reentrancyBlockedOnRefund() public {
        (ReentrantToken rt, PledgeVault v) = _reentrantSetup();
        vm.prank(alice);
        v.contribute(100e6);
        vm.warp(v.deadline());

        rt.arm(address(v), abi.encodeCall(PledgeVault.refund, ()));
        vm.prank(alice);
        v.refund();

        assertTrue(rt.attackFired());
        assertFalse(rt.attackSucceeded());
        assertEq(rt.attackReturn(), abi.encodeWithSelector(PledgeVault.Reentrancy.selector));
        assertEq(rt.balanceOf(alice), START_BALANCE); // refunded exactly once
    }

    function test_reentrancyBlockedOnClaim() public {
        (ReentrantToken rt, PledgeVault v) = _reentrantSetup();
        vm.prank(alice);
        v.contribute(TARGET);
        vm.warp(v.deadline());

        rt.arm(address(v), abi.encodeCall(PledgeVault.claimFunds, ()));
        vm.prank(creator);
        v.claimFunds();

        assertTrue(rt.attackFired());
        assertFalse(rt.attackSucceeded());
        assertEq(rt.attackReturn(), abi.encodeWithSelector(PledgeVault.Reentrancy.selector));
        assertEq(rt.balanceOf(creator), TARGET);
    }

    function test_reentrancyBlockedOnContribute() public {
        (ReentrantToken rt, PledgeVault v) = _reentrantSetup();
        rt.arm(address(v), abi.encodeCall(PledgeVault.contribute, (1)));
        vm.prank(alice);
        v.contribute(100e6);

        assertTrue(rt.attackFired());
        assertFalse(rt.attackSucceeded());
        assertEq(rt.attackReturn(), abi.encodeWithSelector(PledgeVault.Reentrancy.selector));
        assertEq(v.totalRaised(), 100e6);
    }

    function test_guardResetsAfterCallsSoVaultStaysUsable() public {
        (ReentrantToken rt, PledgeVault v) = _reentrantSetup();
        rt.arm(address(v), abi.encodeCall(PledgeVault.contribute, (1)));
        vm.startPrank(alice);
        v.contribute(100e6); // reentrancy attempt blocked
        v.contribute(50e6); // later normal calls still work
        vm.stopPrank();
        assertEq(v.totalRaised(), 150e6);
    }

    // ------------------------------------------------------------- fuzz
    function testFuzz_contributionIsRecordedExactly(uint256 amount) public {
        amount = bound(amount, 1, START_BALANCE);
        _fund(alice, amount);
        assertEq(vault.contributions(alice), amount);
        assertEq(vault.totalRaised(), amount);
        assertEq(token.balanceOf(address(vault)), amount);
    }

    function testFuzz_failedCampaignRefundsExactAmounts(uint256 a, uint256 b) public {
        a = bound(a, 1, 400e6);
        b = bound(b, 1, 400e6); // a + b < TARGET, so the campaign fails
        _fund(alice, a);
        _fund(bob, b);
        vm.warp(deadline);

        vm.prank(alice);
        vault.refund();
        vm.prank(bob);
        vault.refund();

        assertEq(token.balanceOf(alice), START_BALANCE);
        assertEq(token.balanceOf(bob), START_BALANCE);
        assertEq(token.balanceOf(address(vault)), 0);
    }

    function testFuzz_successfulCampaignPaysCreatorTotal(uint256 a, uint256 b) public {
        a = bound(a, 1, START_BALANCE);
        b = bound(b, 1, START_BALANCE);
        vm.assume(a + b >= TARGET);
        _fund(alice, a);
        _fund(bob, b);
        vm.warp(deadline);

        vm.prank(creator);
        vault.claimFunds();

        assertEq(token.balanceOf(creator), a + b);
        assertEq(token.balanceOf(address(vault)), 0);
    }
}