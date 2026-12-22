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

    /// @dev Batas gas saat mengirim pot ke pemenang (cukup untuk wallet biasa dan smart wallet umum).
    uint256 private constant WINNER_CALL_GAS = 50_000;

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

        // Semua yang sudah commit sudah reveal -> langsung undi pemenang
        if (_allRevealed(groupId)) {
            _drawWinner(groupId);
        }
    }

    /// @notice Memajukan fase setelah tenggat lewat. Boleh dipanggil siapa saja.
    /// @dev Anggota mangkir diproses dulu (bagian 6 dan catatan 7.1 no. 2):
    ///      - Deposit: iuran yang belum dibayar ditutup dari jaminan; jika jaminan kurang, sisa jaminan
    ///        diambil dan anggota menjadi defaulter.
    ///      - Commit: anggota yang sudah setor tapi tidak commit didenda PENALTY_BPS dari iuran.
    ///      - Reveal: anggota yang sudah commit tapi tidak reveal didenda PENALTY_BPS, lalu undian.
    ///      Jika fase berikutnya tidak punya siapa pun untuk ditunggu, fase itu langsung dilewati.
    /// @param groupId ID grup
    function advancePhase(uint256 groupId) external nonReentrant {
        Group storage g = _getGroup(groupId);
        uint8 round = g.currentRound;

        // Checks
        if (g.status != GroupStatus.Active) revert GroupNotActive();
        if (block.timestamp <= g.phaseDeadline) revert DeadlineNotPassed();

        if (g.phase == Phase.Deposit) {
            for (uint256 i = 0; i < g.members.length; i++) {
                address m = g.members[i];
                if (!isDefaulter[groupId][m] && !hasDeposited[groupId][round][m]) {
                    _coverDeposit(groupId, m);
                }
            }
            _enterPhase(groupId, Phase.Commit, g.commitDuration);
            if (!_allCommitted(groupId)) return;
            // Tidak ada yang bisa ditunggu di fase Commit (tidak ada yang setor) -> lanjut
        } else if (g.phase == Phase.Commit) {
            for (uint256 i = 0; i < g.members.length; i++) {
                address m = g.members[i];
                if (
                    !isDefaulter[groupId][m] &&
                    hasDeposited[groupId][round][m] &&
                    commitments[groupId][round][m] == bytes32(0)
                ) {
                    _penalize(groupId, m, "tidak commit");
                }
            }
        } else {
            // Phase.Reveal
            for (uint256 i = 0; i < g.members.length; i++) {
                address m = g.members[i];
                if (
                    !isDefaulter[groupId][m] &&
                    commitments[groupId][round][m] != bytes32(0) &&
                    !hasRevealed[groupId][round][m]
                ) {
                    _penalize(groupId, m, "tidak reveal");
                }
            }
            _drawWinner(groupId);
            return;
        }

        // Dari Commit (atau Deposit yang dilewati) -> Reveal
        _enterPhase(groupId, Phase.Reveal, g.revealDuration);
        if (_allRevealed(groupId)) {
            // Tidak ada yang commit, jadi tidak ada yang ditunggu di fase Reveal -> langsung undi
            _drawWinner(groupId);
        }
    }

    /// @notice Menarik sisa jaminan setelah grup Selesai (pola pull payment).
    /// @dev Saldo dinolkan dulu sebelum koin dikirim (checks-effects-interactions).
    ///      Jika pengiriman gagal, seluruh transaksi dibatalkan sehingga saldo tidak hilang.
    /// @param groupId ID grup
    function withdrawCollateral(uint256 groupId) external nonReentrant {
        Group storage g = _getGroup(groupId);

        // Checks
        if (g.status != GroupStatus.Finished) revert GroupNotFinished();
        if (!isMember[groupId][msg.sender]) revert NotMember();
        uint256 amount = collateralBalance[groupId][msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        // Effects
        collateralBalance[groupId][msg.sender] = 0;
        emit CollateralWithdrawn(groupId, msg.sender, amount);

        // Interaction
        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // =========================================================
    // Fungsi view (untuk website)
    // =========================================================

    /// @notice Data lengkap sebuah grup.
    /// @param groupId ID grup
    /// @return Struct Group (parameter, status, ronde, fase, tenggat, pot, seed, anggota)
    function getGroup(uint256 groupId) external view returns (Group memory) {
        return _getGroup(groupId);
    }

    /// @notice Daftar alamat anggota grup sesuai urutan bergabung.
    /// @param groupId ID grup
    /// @return Array alamat anggota
    function getMembers(uint256 groupId) external view returns (address[] memory) {
        return _getGroup(groupId).members;
    }

    /// @notice Status setiap anggota pada ronde tertentu, untuk tabel anggota di website.
    /// @dev Semua array punya urutan yang sama dengan `members`.
    /// @param groupId ID grup
    /// @param round Nomor ronde (mulai dari 1)
    /// @return members Alamat anggota
    /// @return deposited Sudah setor di ronde itu
    /// @return committed Sudah commit di ronde itu
    /// @return revealed Sudah reveal di ronde itu
    /// @return won Sudah pernah menang (di ronde mana pun)
    /// @return defaulter Berstatus defaulter
    /// @return collateral Sisa jaminan saat ini (wei)
    function getMemberStatus(uint256 groupId, uint8 round)
        external
        view
        returns (
            address[] memory members,
            bool[] memory deposited,
            bool[] memory committed,
            bool[] memory revealed,
            bool[] memory won,
            bool[] memory defaulter,
            uint256[] memory collateral
        )
    {
        members = _getGroup(groupId).members;
        uint256 n = members.length;
        deposited = new bool[](n);
        committed = new bool[](n);
        revealed = new bool[](n);
        won = new bool[](n);
        defaulter = new bool[](n);
        collateral = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            address m = members[i];
            deposited[i] = hasDeposited[groupId][round][m];
            committed[i] = commitments[groupId][round][m] != bytes32(0);
            revealed[i] = hasRevealed[groupId][round][m];
            won[i] = hasWon[groupId][m];
            defaulter[i] = isDefaulter[groupId][m];
            collateral[i] = collateralBalance[groupId][m];
        }
    }

    /// @notice Peserta undian ronde berjalan: anggota yang belum pernah menang dan bukan defaulter.
    /// @param groupId ID grup
    /// @return Array alamat peserta undian
    function getEligible(uint256 groupId) external view returns (address[] memory) {
        _getGroup(groupId);
        return _eligible(groupId);
    }

    /// @notice Pemenang ronde tertentu (address(0) jika ronde itu belum diundi).
    /// @param groupId ID grup
    /// @param round Nomor ronde (mulai dari 1)
    /// @return Alamat pemenang
    function getRoundWinner(uint256 groupId, uint8 round) external view returns (address) {
        _getGroup(groupId);
        return roundWinner[groupId][round];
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

    /// @dev true jika semua anggota yang sudah commit (dan bukan defaulter) sudah reveal di ronde berjalan.
    function _allRevealed(uint256 groupId) internal view returns (bool) {
        Group storage g = groups[groupId];
        uint8 round = g.currentRound;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (
                !isDefaulter[groupId][m] &&
                commitments[groupId][round][m] != bytes32(0) &&
                !hasRevealed[groupId][round][m]
            ) return false;
        }
        return true;
    }

    /// @dev true jika minimal satu anggota sudah reveal di ronde berjalan.
    function _anyRevealed(uint256 groupId) internal view returns (bool) {
        Group storage g = groups[groupId];
        uint8 round = g.currentRound;
        for (uint256 i = 0; i < g.members.length; i++) {
            if (hasRevealed[groupId][round][g.members[i]]) return true;
        }
        return false;
    }

    /// @dev Daftar peserta undian: anggota yang belum pernah menang dan bukan defaulter.
    function _eligible(uint256 groupId) internal view returns (address[] memory list) {
        Group storage g = groups[groupId];
        uint256 n;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (!hasWon[groupId][m] && !isDefaulter[groupId][m]) n++;
        }
        list = new address[](n);
        uint256 j;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (!hasWon[groupId][m] && !isDefaulter[groupId][m]) list[j++] = m;
        }
    }

    /// @dev Mengundi pemenang ronde berjalan, mencairkan pot, lalu memulai ronde berikutnya
    ///      atau menyelesaikan grup. Dipanggil dari reveal (semua sudah reveal) atau
    ///      advancePhase (tenggat Reveal lewat).
    function _drawWinner(uint256 groupId) internal {
        Group storage g = groups[groupId];
        uint8 round = g.currentRound;
        uint256 amount = g.pot;
        g.pot = 0;

        address[] memory eligible = _eligible(groupId);

        // Peserta undian kosong (keputusan 6.1 no. 6): pot dibagi rata ke jaminan
        // semua anggota yang bukan defaulter, sisa pembagian ke anggota pertama, lalu grup selesai.
        if (eligible.length == 0) {
            _splitPotToCollateral(groupId, amount);
            _finishGroup(groupId);
            return;
        }

        // Seed dari reveal; jika tidak ada yang reveal sama sekali, pakai blockhash (keterbatasan, bagian 7.3)
        bytes32 seed = _anyRevealed(groupId) ? g.seed : blockhash(block.number - 1);
        address winner = eligible[uint256(seed) % eligible.length];

        // Effects: catat pemenang, lalu mulai ronde berikutnya atau selesai
        hasWon[groupId][winner] = true;
        roundWinner[groupId][round] = winner;
        emit WinnerDrawn(groupId, round, winner, amount);

        if (round >= g.maxMembers || eligible.length == 1) {
            // Ronde terakhir, atau pemenang ini adalah peserta undian terakhir
            _finishGroup(groupId);
        } else {
            _startRound(groupId);
        }

        // Interaction: kirim pot ke pemenang. Jika gagal (misalnya pemenang contract yang
        // menolak koin), jumlahnya dicatat ke jaminannya supaya arisan tidak macet (bagian 7.6).
        // Gas dibatasi supaya pemenang berupa contract jahat tidak bisa menghabiskan gas
        // dan membuat transaksi reveal/advancePhase gagal (arisan macet).
        if (amount > 0) {
            (bool ok, ) = winner.call{value: amount, gas: WINNER_CALL_GAS}("");
            if (!ok) {
                collateralBalance[groupId][winner] += amount;
            }
        }
    }

    /// @dev Membagi rata `amount` ke collateralBalance semua anggota yang bukan defaulter.
    ///      Sisa pembagian (wei) masuk ke anggota bukan-defaulter pertama. Jika semua anggota
    ///      defaulter, dana tetap tersimpan di contract (tidak ada penerima yang sah).
    function _splitPotToCollateral(uint256 groupId, uint256 amount) internal {
        if (amount == 0) return;
        Group storage g = groups[groupId];
        uint256 n;
        address first;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (!isDefaulter[groupId][m]) {
                if (n == 0) first = m;
                n++;
            }
        }
        if (n == 0) return;
        uint256 share = amount / n;
        for (uint256 i = 0; i < g.members.length; i++) {
            address m = g.members[i];
            if (!isDefaulter[groupId][m]) collateralBalance[groupId][m] += share;
        }
        collateralBalance[groupId][first] += amount - share * n;
    }

    /// @dev Menutup iuran anggota yang tidak setor dari jaminannya (keputusan 6.1 no. 1).
    ///      hasDeposited tetap false (catatan 7.1 no. 1). Jika jaminan kurang dari iuran,
    ///      sisa jaminan diambil dan anggota ditandai defaulter.
    function _coverDeposit(uint256 groupId, address member) internal {
        Group storage g = groups[groupId];
        uint256 balance = collateralBalance[groupId][member];
        if (balance >= g.contribution) {
            collateralBalance[groupId][member] = balance - g.contribution;
            g.pot += g.contribution;
            emit MemberPenalized(groupId, g.currentRound, member, g.contribution, "tidak setor");
        } else {
            collateralBalance[groupId][member] = 0;
            g.pot += balance;
            isDefaulter[groupId][member] = true;
            emit MemberPenalized(groupId, g.currentRound, member, balance, "defaulter");
        }
    }

    /// @dev Denda tetap PENALTY_BPS dari iuran, diambil dari jaminan dan masuk pot ronde berjalan.
    ///      Jika jaminan kurang, hanya sisa jaminan yang diambil; tidak menjadi defaulter (keputusan 6.1 no. 3).
    function _penalize(uint256 groupId, address member, string memory reason) internal {
        Group storage g = groups[groupId];
        uint256 fine = (g.contribution * PENALTY_BPS) / 10_000;
        uint256 balance = collateralBalance[groupId][member];
        uint256 taken = balance < fine ? balance : fine;
        collateralBalance[groupId][member] = balance - taken;
        g.pot += taken;
        emit MemberPenalized(groupId, g.currentRound, member, taken, reason);
    }

    /// @dev Menandai grup Selesai. Setelah ini anggota bisa menarik sisa jaminan.
    function _finishGroup(uint256 groupId) internal {
        groups[groupId].status = GroupStatus.Finished;
        emit GroupFinished(groupId);
    }

    // Tidak ada constructor berparameter dan tidak ada receive()/fallback():
    // koin yang dikirim langsung ke alamat contract otomatis ditolak.
}
