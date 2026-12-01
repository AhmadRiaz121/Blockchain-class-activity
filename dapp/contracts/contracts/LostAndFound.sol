// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title LostAndFound - post a lost item with an ETH bounty, a finder claims it, the owner approves and pays.
/// @notice Every state change emits an event so the off-chain indexer (our backend) can rebuild full state.
///         Status machine per item: Open -> Claimed -> Approved
///                                   Open -> Cancelled (owner, only after the deadline, only while still Open)
contract LostAndFound {
    enum Status {
        Open,
        Claimed,
        Approved,
        Cancelled
    }

    struct Item {
        address owner; // who posted the item and funded the bounty
        address finder; // set once someone claims it
        uint256 bounty; // wei, held by this contract until approved or refunded
        uint64 deadline; // unix seconds; owner may cancel for a refund only after this, and only if still Open
        Status status;
    }

    uint256 public itemCount;
    mapping(uint256 => Item) public items;

    event ItemPosted(
        uint256 indexed itemId,
        address indexed owner,
        string description,
        uint256 bounty,
        uint64 deadline
    );
    event ItemClaimed(uint256 indexed itemId, address indexed finder, string note);
    event ClaimApproved(uint256 indexed itemId, address indexed finder, uint256 bounty);
    event ItemCancelled(uint256 indexed itemId, uint256 refund);

    error ZeroBounty();
    error ItemNotFound(uint256 itemId);
    error NotOwner(uint256 itemId);
    error OwnerCannotClaim(uint256 itemId);
    error ItemNotOpen(uint256 itemId);
    error ItemNotClaimed(uint256 itemId);
    error DeadlineNotReached(uint256 itemId, uint64 deadline);
    error TransferFailed();

    /// @notice Post a lost item with a bounty. msg.value is held by the contract.
    function postItem(string calldata description, uint64 deadline) external payable returns (uint256 itemId) {
        if (msg.value == 0) revert ZeroBounty();

        itemId = ++itemCount; // ids start at 1
        items[itemId] = Item({
            owner: msg.sender,
            finder: address(0),
            bounty: msg.value,
            deadline: deadline,
            status: Status.Open
        });

        emit ItemPosted(itemId, msg.sender, description, msg.value, deadline);
    }

    /// @notice Claim a lost item as its finder. Anyone but the owner, while the item is still Open.
    function claimItem(uint256 itemId, string calldata note) external {
        Item storage it = _get(itemId);
        if (it.status != Status.Open) revert ItemNotOpen(itemId);
        if (msg.sender == it.owner) revert OwnerCannotClaim(itemId);

        it.finder = msg.sender;
        it.status = Status.Claimed;

        emit ItemClaimed(itemId, msg.sender, note);
    }

    /// @notice Owner approves the current claim, paying the bounty to the finder.
    function approveClaim(uint256 itemId) external {
        Item storage it = _get(itemId);
        if (msg.sender != it.owner) revert NotOwner(itemId);
        if (it.status != Status.Claimed) revert ItemNotClaimed(itemId);

        uint256 amount = it.bounty;
        address finder = it.finder;
        it.status = Status.Approved; // effects before interaction
        it.bounty = 0;

        emit ClaimApproved(itemId, finder, amount);

        (bool ok, ) = finder.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Owner reclaims the bounty if the item is still unclaimed after its deadline.
    function cancelAndRefund(uint256 itemId) external {
        Item storage it = _get(itemId);
        if (msg.sender != it.owner) revert NotOwner(itemId);
        if (it.status != Status.Open) revert ItemNotOpen(itemId);
        if (block.timestamp < it.deadline) revert DeadlineNotReached(itemId, it.deadline);

        uint256 amount = it.bounty;
        it.status = Status.Cancelled; // effects before interaction
        it.bounty = 0;

        emit ItemCancelled(itemId, amount);

        (bool ok, ) = it.owner.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function _get(uint256 itemId) private view returns (Item storage it) {
        it = items[itemId];
        if (it.owner == address(0)) revert ItemNotFound(itemId);
    }
}
