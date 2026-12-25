// Ambil data grup dari contract: daftar semua grup (useGroups) dan detail satu grup (useGroup).
// Data dibaca ulang setiap beberapa detik, jadi perubahan dari akun lain ikut tampil tanpa muat ulang halaman.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useArisanContract } from './useArisanContract'
import { useWallet } from '../context/WalletContext'
import { getDeployBlock } from '../config/networks'

const REFRESH_MS = 4000

/** Urutan sama dengan enum GroupStatus dan Phase di ArisanChain.sol. */
export const GROUP_STATUS = { OPEN: 0, ACTIVE: 1, FINISHED: 2 }
export const PHASE = { DEPOSIT: 0, COMMIT: 1, REVEAL: 2 }
export const PHASE_NAMES = ['Setor', 'Commit', 'Reveal']

/** Hasil getGroup (angka berupa bigint) -> objek biasa. Nominal tetap bigint dalam wei. */
function toGroup(id, g) {
  return {
    id,
    creator: g.creator,
    contribution: g.contribution,
    collateral: g.collateral,
    maxMembers: Number(g.maxMembers),
    roundSeconds: Number(g.depositDuration + g.commitDuration + g.revealDuration),
    status: Number(g.status),
    currentRound: Number(g.currentRound),
    phase: Number(g.phase),
    phaseDeadline: Number(g.phaseDeadline), // detik (timestamp)
    pot: g.pot,
    members: [...g.members],
  }
}

/** Semua grup, terbaru lebih dulu. */
async function loadGroups(contract) {
  const count = Number(await contract.groupCount())
  const ids = Array.from({ length: count }, (_, i) => count - i)
  return Promise.all(ids.map(async (id) => toGroup(id, await contract.getGroup(id))))
}

/** Satu grup + status tiap anggota di ronde berjalan + pemenang tiap ronde. */
async function loadGroup(contract, id, deployBlock) {
  // id berasal dari alamat halaman (teks); contract menolak yang bukan bilangan bulat
  const group = toGroup(Number(id), await contract.getGroup(id))
  const [status, draws] = await Promise.all([
    contract.getMemberStatus(id, group.currentRound),
    // Jumlah yang dicairkan hanya tercatat di event, tidak di state contract
    contract.queryFilter(contract.filters.WinnerDrawn(id), deployBlock),
  ])
  return {
    ...group,
    memberStatus: status.members.map((address, i) => ({
      address,
      deposited: status.deposited[i],
      committed: status.committed[i],
      revealed: status.revealed[i],
      won: status.won[i],
      defaulter: status.defaulter[i],
      collateral: status.collateral[i],
    })),
    winners: draws.map(({ args }) => ({ round: Number(args.round), address: args.winner, amount: args.amount })),
  }
}

/** Jalankan load(contract) sekarang dan setiap REFRESH_MS. data dan error bernilai null selama memuat. */
export function useContractData(load) {
  const { contract } = useArisanContract()
  // contract dan load ikut disimpan supaya data jaringan atau grup sebelumnya tidak ikut tampil
  const [state, setState] = useState({ contract: null, load: null, data: null, error: null })
  const lastRequest = useRef(0)
  const lastApplied = useRef(0)

  const reload = useCallback(async () => {
    if (!contract) return
    const request = ++lastRequest.current
    let data = null
    let error = null
    try {
      data = await load(contract)
    } catch (err) {
      error = err
    }
    // Abaikan jawaban lama yang datang belakangan
    if (request < lastApplied.current) return
    lastApplied.current = request
    setState((prev) => {
      // Gagal membaca ulang (misalnya jaringan putus sebentar): data terakhir tetap ditampilkan bersama pesan error
      const lastData = prev.contract === contract && prev.load === load ? prev.data : null
      return { contract, load, data: data ?? lastData, error }
    })
  }, [contract, load])

  useEffect(() => {
    let active = true
    let timer
    const refresh = async () => {
      await reload()
      if (active) timer = setTimeout(refresh, REFRESH_MS)
    }
    refresh()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [reload])

  const isCurrent = contract !== null && state.contract === contract && state.load === load
  return { data: isCurrent ? state.data : null, error: isCurrent ? state.error : null, reload }
}

export function useGroups() {
  const { data, error, reload } = useContractData(loadGroups)
  return { groups: data, error, reload }
}

export function useGroup(id) {
  const { chainId } = useWallet()
  const load = useCallback((contract) => loadGroup(contract, id, getDeployBlock(chainId)), [id, chainId])
  const { data, error, reload } = useContractData(load)
  return { group: data, error, reload }
}
