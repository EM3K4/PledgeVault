// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev Minimal ERC-20 surface used by the vault.
interface IERC20Minimal {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title PledgeVault
/// @notice Single-campaign crowdfunding vault. Supporters pledge an ERC-20
///         (tUSD8) before the deadline. If the target is met, the creator
///         claims everything after the deadline; otherwise each supporter
///         refunds their own contribution.
contract PledgeVault {
    // ---------------------------------------------------------------- types
    enum State {
        Active, // before deadline
        Successful, // after deadline, target met, not yet claimed
        Failed, // after deadline, target missed (refunds open)
        Withdrawn // creator has claimed the funds
    }

    // --------------------------------------------------------------- errors
    error InvalidToken();
    error InvalidCreator();
    error InvalidTarget();
    error InvalidDeadline();
    error ZeroAmount();
    error CampaignEnded();
    error CampaignActive();
    error TargetNotReached();
    error TargetReached();
    error NotCreator();
    error AlreadyClaimed();
    error NothingToRefund();
    error TransferFailed();
    error Reentrancy();

    // --------------------------------------------------------------- events
    event CampaignCreated(address indexed creator, address indexed token, uint256 target, uint256 deadline);
    event Contributed(address indexed contributor, uint256 amount, uint256 totalRaised);
    event FundsClaimed(address indexed creator, uint256 amount);
    event Refunded(address indexed contributor, uint256 amount);

    // -------------------------------------------------------------- storage
    address public immutable token;
    address public immutable creator;
    uint256 public immutable target;
    uint256 public immutable deadline;

    uint256 public totalRaised;
    bool public fundsClaimed;
    mapping(address => uint256) public contributions;

    uint256 private constant _NOT_ENTERED = 1;
    uint256 private constant _ENTERED = 2;
    uint256 private _status = _NOT_ENTERED;

    // ------------------------------------------------------------ modifiers
    modifier nonReentrant() {
        if (_status == _ENTERED) revert Reentrancy();
        _status = _ENTERED;
        _;
        _status = _NOT_ENTERED;
    }

    // ---------------------------------------------------------- constructor
    /// @param token_    ERC-20 used for pledges (tUSD8).
    /// @param creator_  Address allowed to claim funds on success.
    /// @param target_   Funding goal in token base units (tUSD8 has 6 decimals).
    /// @param deadline_ Unix timestamp; must be in the future.
    constructor(address token_, address creator_, uint256 target_, uint256 deadline_) {
        if (token_ == address(0) || token_.code.length == 0) revert InvalidToken();
        if (creator_ == address(0)) revert InvalidCreator();
        if (target_ == 0) revert InvalidTarget();
        if (deadline_ <= block.timestamp) revert InvalidDeadline();

        token = token_;
        creator = creator_;
        target = target_;
        deadline = deadline_;

        emit CampaignCreated(creator_, token_, target_, deadline_);
    }

    // ------------------------------------------------------------- external
    /// @notice Pledge `amount` tokens. Caller must have approved this contract.
    function contribute(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (block.timestamp >= deadline) revert CampaignEnded();

        // Measure what actually arrived (guards against fee-on-transfer tokens).
        uint256 balanceBefore = IERC20Minimal(token).balanceOf(address(this));
        _safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20Minimal(token).balanceOf(address(this)) - balanceBefore;
        if (received == 0) revert ZeroAmount();

        contributions[msg.sender] += received;
        totalRaised += received;

        emit Contributed(msg.sender, received, totalRaised);
    }

    /// @notice Creator withdraws all funds once the deadline has passed and
    ///         the target was reached. Can only happen once.
    function claimFunds() external nonReentrant {
        if (msg.sender != creator) revert NotCreator();
        if (block.timestamp < deadline) revert CampaignActive();
        if (totalRaised < target) revert TargetNotReached();
        if (fundsClaimed) revert AlreadyClaimed();

        fundsClaimed = true; // effect before interaction
        uint256 amount = totalRaised;
        _safeTransfer(creator, amount);

        emit FundsClaimed(creator, amount);
    }

    /// @notice Contributor reclaims their own pledge after a failed campaign.
    function refund() external nonReentrant {
        if (block.timestamp < deadline) revert CampaignActive();
        if (totalRaised >= target) revert TargetReached();

        uint256 amount = contributions[msg.sender];
        if (amount == 0) revert NothingToRefund();

        contributions[msg.sender] = 0; // effect before interaction
        _safeTransfer(msg.sender, amount);

        emit Refunded(msg.sender, amount);
    }

    // ---------------------------------------------------------------- views
    function state() external view returns (State) {
        if (fundsClaimed) return State.Withdrawn;
        if (block.timestamp < deadline) return State.Active;
        return totalRaised >= target ? State.Successful : State.Failed;
    }

    // ------------------------------------------------------------- internal
    function _safeTransfer(address to, uint256 amount) private {
        (bool ok, bytes memory data) = token.call(abi.encodeCall(IERC20Minimal.transfer, (to, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address from, address to, uint256 amount) private {
        (bool ok, bytes memory data) =
            token.call(abi.encodeCall(IERC20Minimal.transferFrom, (from, to, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}