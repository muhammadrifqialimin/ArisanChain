// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ArisanChain
/// @notice Arisan berbasis blockchain: iuran dan jaminan dipegang contract,
///         pemenang diundi dengan commit-reveal, dan pot dicairkan otomatis.
/// @dev Memakai koin native jaringan (CointMU di kampus, ETH tes di Hardhat lokal).
///      Tidak ada owner, tidak ada fungsi admin penarik dana, tidak upgradeable.
contract ArisanChain is ReentrancyGuard {
    // =========================================================
    // Enum & struct
    // =========================================================

    /// @notice Status grup: Open (menerima anggota), Active (arisan berjalan), Finished (selesai)
    enum GroupStatus { Open, Active, Finished }

    /// @notice Fase dalam satu ronde
    enum Phase { Deposit, Commit, Reveal }

    struct Group {
        address creator;
        uint256 contribution;      // iuran per ronde (dalam wei, satuan terkecil koin native)
        uint256 collateral;        // jaminan per anggota (wei)
        uint8   maxMembers;
        uint32  depositDuration;   // detik
        uint32  commitDuration;    // detik
        uint32  revealDuration;    // detik
        GroupStatus status;
        uint8   currentRound;      // mulai dari 1
        Phase   phase;
        uint256 phaseDeadline;     // timestamp batas fase berjalan
        uint256 pot;               // total dana ronde berjalan
        bytes32 seed;              // akumulasi angka acak ronde berjalan
        address[] members;
    }

    // =========================================================
    // State
    // =========================================================

    /// @notice Denda tidak commit / tidak reveal: 10% dari iuran (dalam basis poin)
    uint256 public constant PENALTY_BPS = 1000;

    /// @notice Jumlah grup yang pernah dibuat (ID grup dimulai dari 1)
    uint256 public groupCount;

    mapping(uint256 => Group) internal groups;
    mapping(uint256 => mapping(address => bool))    internal isMember;
    mapping(uint256 => mapping(address => bool))    internal hasWon;
    mapping(uint256 => mapping(address => bool))    internal isDefaulter;
    mapping(uint256 => mapping(address => uint256)) internal collateralBalance;

    // groupId => ronde => anggota => ...
    mapping(uint256 => mapping(uint8 => mapping(address => bool)))    internal hasDeposited;
    mapping(uint256 => mapping(uint8 => mapping(address => bytes32))) internal commitments;
    mapping(uint256 => mapping(uint8 => mapping(address => bool)))    internal hasRevealed;
    mapping(uint256 => mapping(uint8 => address))                     internal roundWinner;

    // =========================================================
    // Event
    // =========================================================

    event GroupCreated(uint256 indexed groupId, address indexed creator, uint256 contribution, uint256 collateral, uint8 maxMembers);
    event MemberJoined(uint256 indexed groupId, address indexed member);
    event GroupActivated(uint256 indexed groupId);
    event Deposited(uint256 indexed groupId, uint8 indexed round, address indexed member, uint256 amount);
    event Committed(uint256 indexed groupId, uint8 indexed round, address indexed member);
    event Revealed(uint256 indexed groupId, uint8 indexed round, address indexed member);
    event PhaseAdvanced(uint256 indexed groupId, uint8 indexed round, Phase phase, uint256 deadline);
    /// @dev reason hanya salah satu dari: "tidak setor", "tidak commit", "tidak reveal", "defaulter"
    event MemberPenalized(uint256 indexed groupId, uint8 indexed round, address indexed member, uint256 amount, string reason);
    event WinnerDrawn(uint256 indexed groupId, uint8 indexed round, address indexed winner, uint256 amount);
    event GroupFinished(uint256 indexed groupId);
    event CollateralWithdrawn(uint256 indexed groupId, address indexed member, uint256 amount);

    // =========================================================
    // Error
    // =========================================================

    error GroupNotFound();
    error GroupNotOpen();
    error GroupNotActive();
    error GroupFull();
    error AlreadyMember();
    error NotMember();
    error WrongPhase();
    error AlreadyDeposited();
    error NotDeposited();
    error AlreadyCommitted();
    error NotCommitted();
    error AlreadyRevealed();
    error InvalidReveal();
    error DeadlineNotPassed();
    error DeadlinePassed();
    error InvalidParams();
    error NothingToWithdraw();
    error IsDefaulter();
    error GroupNotFinished();
    error WrongAmount();
    error TransferFailed();

    // Tidak ada constructor berparameter dan tidak ada receive()/fallback():
    // koin yang dikirim langsung ke alamat contract otomatis ditolak.
}
