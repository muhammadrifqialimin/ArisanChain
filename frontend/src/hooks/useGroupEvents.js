// Riwayat semua grup dari event contract, terbaru lebih dulu. Dibaca ulang otomatis seperti data grup.
import { useCallback, useEffect, useState } from 'react'
import { useContractData } from './useGroups'
import { useWallet } from '../context/WalletContext'
import { getDeployBlock } from '../config/networks'

async function loadEvents(contract, deployBlock) {
  // groupCount juga memastikan contract-nya ada: di alamat tanpa contract, pencarian event hanya kosong tanpa error
  const [groupCount, logs] = await Promise.all([contract.groupCount(), contract.queryFilter('*', deployBlock)])
  const collaterals = new Map(
    logs.filter((log) => log.eventName === 'GroupCreated').map(({ args }) => [args.groupId, args.collateral])
  )
  const events = logs.map((log) => ({
    id: `${log.transactionHash}-${log.index}`,
    name: log.eventName,
    groupId: Number(log.args.groupId),
    args: log.args,
    // Event MemberJoined tidak mencatat jumlah jaminan, jadi diambil dari GroupCreated grup yang sama
    collateral: collaterals.get(log.args.groupId),
    txHash: log.transactionHash,
    log,
  }))
  return { groupCount: Number(groupCount), events: events.reverse() }
}

/** groupCount dan events bernilai null selama memuat. */
export function useGroupEvents() {
  const { chainId } = useWallet()
  const load = useCallback((contract) => loadEvents(contract, getDeployBlock(chainId)), [chainId])
  const { data, error, reload } = useContractData(load)
  return { events: data?.events ?? null, groupCount: data?.groupCount ?? null, error, reload }
}

// Waktu tidak tercatat di event, hanya di bloknya. Isi blok tidak berubah, jadi cukup dibaca sekali.
const blockTimes = new Map() // hash blok -> Promise berisi timestamp (detik)

function readBlockTime(log) {
  if (!blockTimes.has(log.blockHash)) {
    const time = log.getBlock().then((block) => block.timestamp)
    time.catch(() => blockTimes.delete(log.blockHash)) // gagal: dicoba lagi saat data dibaca ulang
    blockTimes.set(log.blockHash, time)
  }
  return blockTimes.get(log.blockHash)
}

/** Waktu sebuah event dalam detik, atau null selama memuat. Hanya dibaca untuk event yang sedang tampil. */
export function useEventTime(log) {
  const [time, setTime] = useState(null)
  useEffect(() => {
    let active = true
    readBlockTime(log).then(
      (value) => active && setTime(value),
      () => {}
    )
    return () => {
      active = false
    }
  }, [log])
  return time
}
