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

    // =========================================================
    // Fungsi utama
    // =========================================================

    /// @notice Membuat grup arisan baru berstatus Open.
    /// @dev Pembuat grup tidak otomatis menjadi anggota; ia harus memanggil joinGroup seperti orang lain.
    /// @param contribution Iuran per ronde (wei), harus lebih dari 0
    /// @param collateral Jaminan per anggota (wei), minimal sama dengan iuran
    /// @param maxMembers Jumlah anggota, 3 sampai 10 (sekaligus jumlah ronde)
    /// @param depositDuration Lama fase setor (detik), lebih dari 0
    /// @param commitDuration Lama fase commit (detik), lebih dari 0
    /// @param revealDuration Lama fase reveal (detik), lebih dari 0
    /// @return groupId ID grup yang baru dibuat (dimulai dari 1)
    function createGroup(
        uint256 contribution,
        uint256 collateral,
        uint8 maxMembers,
        uint32 depositDuration,
        uint32 commitDuration,
        uint32 revealDuration
    ) external returns (uint256 groupId) {
        // Validasi input (bagian 7.6)
        if (maxMembers < 3 || maxMembers > 10) revert InvalidParams();
        if (contribution == 0) revert InvalidParams();
        if (collateral < contribution) revert InvalidParams();
        if (depositDuration == 0 || commitDuration == 0 || revealDuration == 0) revert InvalidParams();

        groupId = ++groupCount;

        Group storage g = groups[groupId];
        g.creator = msg.sender;
        g.contribution = contribution;
        g.collateral = collateral;
        g.maxMembers = maxMembers;
        g.depositDuration = depositDuration;
        g.commitDuration = commitDuration;
        g.revealDuration = revealDuration;
        // status otomatis Open (nilai awal enum), currentRound 0 sampai grup aktif

        emit GroupCreated(groupId, msg.sender, contribution, collateral, maxMembers);
    }

    /// @notice Bergabung ke grup yang masih Open dengan menyetor jaminan.
    /// @dev msg.value harus tepat sama dengan jaminan grup. Saat anggota mencapai maxMembers,
    ///      grup otomatis Active dan ronde 1 dimulai di fase Deposit.
    /// @param groupId ID grup yang ingin diikuti
    function joinGroup(uint256 groupId) external payable nonReentrant {
        Group storage g = _getGroup(groupId);

        // Checks
        if (g.status != GroupStatus.Open) revert GroupNotOpen();
        if (isMember[groupId][msg.sender]) revert AlreadyMember();
        if (g.members.length >= g.maxMembers) revert GroupFull();
        if (msg.value != g.collateral) revert WrongAmount();

        // Effects (tidak ada interaksi keluar: koin sudah masuk lewat msg.value)
        isMember[groupId][msg.sender] = true;
        collateralBalance[groupId][msg.sender] = msg.value;
        g.members.push(msg.sender);
        emit MemberJoined(groupId, msg.sender);

        // Grup penuh -> aktif dan ronde 1 dimulai
        if (g.members.length == g.maxMembers) {
            g.status = GroupStatus.Active;
            emit GroupActivated(groupId);
            _startRound(groupId);
        }
    }

    /// @notice Menyetor iuran untuk ronde berjalan.
    /// @dev Hanya di fase Deposit dan sebelum tenggat. msg.value harus tepat sama dengan iuran.
    ///      Anggota yang sudah menang tetap wajib setor. Jika semua anggota (selain defaulter)
    ///      sudah setor, fase otomatis pindah ke Commit.
    /// @param groupId ID grup
    function deposit(uint256 groupId) external payable nonReentrant {
        Group storage g = _getGroup(groupId);
        uint8 round = g.currentRound;

        // Checks
        if (g.status != GroupStatus.Active) revert GroupNotActive();
        if (!isMember[groupId][msg.sender]) revert NotMember();
        if (g.phase != Phase.Deposit) revert WrongPhase();
        if (block.timestamp > g.phaseDeadline) revert DeadlinePassed();
        if (isDefaulter[groupId][msg.sender]) revert IsDefaulter();
        if (hasDeposited[groupId][round][msg.sender]) revert AlreadyDeposited();
        if (msg.value != g.contribution) revert WrongAmount();

        // Effects
        hasDeposited[groupId][round][msg.sender] = true;
        g.pot += msg.value;
        emit Deposited(groupId, round, msg.sender, msg.value);

        // Semua sudah setor -> langsung ke fase Commit
        if (_allDeposited(groupId)) {
            _enterPhase(groupId, Phase.Commit, g.commitDuration);
        }
    }

    /// @notice Mengirim hash dari angka rahasia (commit) untuk ronde berjalan.
    /// @dev Hash dibuat di frontend: keccak256(abi.encodePacked(secret, msg.sender, groupId, uint256(round))).
    ///      Hanya anggota yang sudah setor di ronde ini yang boleh commit. Jika semua yang sudah setor
    ///      sudah commit, fase otomatis pindah ke Reveal.
    /// @param groupId ID grup
    /// @param commitHash Hash angka rahasia, tidak boleh bytes32(0)
    function commit(uint256 groupId, bytes32 commitHash) external {
        Group storage g = _getGroup(groupId);
        uint8 round = g.currentRound;

        // Checks
        if (g.status != GroupStatus.Active) revert GroupNotActive();
        if (!isMember[groupId][msg.sender]) revert NotMember();
        if (g.phase != Phase.Commit) revert WrongPhase();
        if (block.timestamp > g.phaseDeadline) revert DeadlinePassed();
        if (isDefaulter[groupId][msg.sender]) revert IsDefaulter();
        if (!hasDeposited[groupId][round][msg.sender]) revert NotDeposited();
        if (commitHash == bytes32(0)) revert InvalidParams();
        if (commitments[groupId][round][msg.sender] != bytes32(0)) revert AlreadyCommitted();

        // Effects
        commitments[groupId][round][msg.sender] = commitHash;
        emit Committed(groupId, round, msg.sender);

        // Semua yang sudah setor sudah commit -> langsung ke fase Reveal
        if (_allCommitted(groupId)) {
            _enterPhase(groupId, Phase.Reveal, g.revealDuration);
        }
    }

    /// @notice Membuka angka rahasia (reveal) yang sebelumnya di-commit.
    /// @dev Contract menghitung ulang hash dengan rumus yang sama seperti frontend.
    ///      round di-cast ke uint256 supaya dikemas 32 byte, sama dengan frontend (bagian 7.3).
    ///      Secret digabung ke seed dengan XOR supaya urutan reveal tidak memengaruhi hasil.
    /// @param groupId ID grup
    /// @param secret Angka rahasia 32 byte yang dipakai saat commit
    function reveal(uint256 groupId, bytes32 secret) external nonReentrant {
        Group storage g = _getGroup(groupId);
        uint8 round = g.currentRound;

        // Checks
        if (g.status != GroupStatus.Active) revert GroupNotActive();
        if (!isMember[groupId][msg.sender]) revert NotMember();
        if (g.phase != Phase.Reveal) revert WrongPhase();
        if (block.timestamp > g.phaseDeadline) revert DeadlinePassed();
        bytes32 committed = commitments[groupId][round][msg.sender];
        if (committed == bytes32(0)) revert NotCommitted();
        if (hasRevealed[groupId][round][msg.sender]) revert AlreadyRevealed();
        if (keccak256(abi.encodePacked(secret, msg.sender, groupId, uint256(round))) != committed) {
            revert InvalidReveal();
        }

        // Effects
        hasRevealed[groupId][round][msg.sender] = true;
        g.seed ^= keccak256(abi.encodePacked(secret));
        emit Revealed(groupId, round, msg.sender);
    }

    // =========================================================
    // Fungsi internal
    // =========================================================

    /// @dev Mengambil grup dan memastikan grup itu ada (ID dimulai dari 1).
    function _getGroup(uint256 groupId) internal view returns (Group storage) {
        if (groupId == 0 || groupId > groupCount) revert GroupNotFound();
        return groups[groupId];
    }

    /// @dev Memulai ronde baru: nomor ronde naik 1, fase kembali ke Deposit,
    ///      pot dan seed di-reset, lalu tenggat fase setor dihitung dari sekarang.
    function _startRound(uint256 groupId) internal {
        Group storage g = groups[groupId];
        g.currentRound += 1;
        g.phase = Phase.Deposit;
        g.pot = 0;
        g.seed = bytes32(0);
        g.phaseDeadline = block.timestamp + g.depositDuration;
        emit PhaseAdvanced(groupId, g.currentRound, Phase.Deposit, g.phaseDeadline);
    }

    /// @dev Pindah ke fase berikutnya dalam ronde yang sama dan hitung tenggat barunya.
    function _enterPhase(uint256 groupId, Phase phase, uint32 duration) internal {
        Group storage g = groups[groupId];
        g.phase = phase;
        g.phaseDeadline = block.timestamp + duration;
        emit PhaseAdvanced(groupId, g.currentRound, phase, g.phaseDeadline);
    }

    /// @dev true jika semua anggota yang bukan defaulter sudah setor di ronde berjalan.
    ///      Loop aman karena anggota maksimal 10 (bagian 7.1 catatan no. 3).
    function _allDeposited(uint256 groupId) internal view returns (bool) {
        Group storage g = groups[groupId];
        uint8 round = g.currentRound;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (!isDefaulter[groupId][m] && !hasDeposited[groupId][round][m]) return false;
        }
        return true;
    }

    /// @dev true jika semua anggota yang sudah setor (dan bukan defaulter) sudah commit di ronde berjalan.
    ///      Anggota yang iurannya ditutup jaminan (hasDeposited = false) tidak ditunggu.
    function _allCommitted(uint256 groupId) internal view returns (bool) {
        Group storage g = groups[groupId];
        uint8 round = g.currentRound;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (
                !isDefaulter[groupId][m] &&
                hasDeposited[groupId][round][m] &&
                commitments[groupId][round][m] == bytes32(0)
            ) return false;
        }
        return true;
    }

    // Tidak ada constructor berparameter dan tidak ada receive()/fallback():
    // koin yang dikirim langsung ke alamat contract otomatis ditolak.
}
