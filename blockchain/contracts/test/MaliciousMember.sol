// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "../ArisanChain.sol";

/// @title MaliciousMember (KHUSUS TEST, jangan pernah di-deploy)
/// @notice Anggota arisan berupa smart contract dengan perilaku jahat saat menerima koin.
///         Dipakai oleh security.test.js untuk membuktikan ArisanChain tetap aman.
contract MaliciousMember {
    /// @notice Perilaku saat contract ini menerima koin
    /// Accept: terima normal | Reject: selalu menolak | BurnGas: habiskan gas | Reenter: coba tarik jaminan lagi
    enum Mode { Accept, Reject, BurnGas, Reenter }

    ArisanChain public immutable arisan;
    Mode public mode;
    uint256 public reenterGroupId;
    bool public reentryAttempted;
    bool public reentrySucceeded;

    constructor(ArisanChain _arisan) {
        arisan = _arisan;
    }

    /// @notice Ganti perilaku saat menerima koin
    function setMode(Mode _mode, uint256 groupId) external {
        mode = _mode;
        reenterGroupId = groupId;
    }

    // Meneruskan aksi arisan atas nama contract ini (msg.sender di ArisanChain = alamat contract ini)
    function join(uint256 groupId) external payable {
        arisan.joinGroup{value: msg.value}(groupId);
    }

    function deposit(uint256 groupId) external payable {
        arisan.deposit{value: msg.value}(groupId);
    }

    function commit(uint256 groupId, bytes32 commitHash) external {
        arisan.commit(groupId, commitHash);
    }

    function reveal(uint256 groupId, bytes32 secret) external {
        arisan.reveal(groupId, secret);
    }

    function withdraw(uint256 groupId) external {
        arisan.withdrawCollateral(groupId);
    }

    receive() external payable {
        if (mode == Mode.Reject) {
            revert("menolak koin");
        } else if (mode == Mode.BurnGas) {
            // loop tanpa henti sampai gas habis
            uint256 i;
            while (true) {
                i++;
            }
        } else if (mode == Mode.Reenter) {
            // Coba tarik jaminan lagi selagi transaksi pertama belum selesai (serangan reentrancy)
            reentryAttempted = true;
            try arisan.withdrawCollateral(reenterGroupId) {
                reentrySucceeded = true;
            } catch {
                // diblokir oleh nonReentrant: biarkan transaksi pertama tetap berhasil
            }
        }
    }
}
