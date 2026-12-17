export type DiffLineType = "context" | "added" | "removed" | "separator"

export interface DiffLine {
  type: DiffLineType
  text: string
}

export interface LineDiffResult {
  lines: DiffLine[]
  added: number
  removed: number
}

const MAX_LCS_CELLS = 400_000

function splitLines(text: string): string[] {
  if (text === "") return []
  const normalized = text.replace(/\r\n/g, "\n")
  const lines = normalized.split("\n")
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop()
  }
  return lines
}

export function computeLineDiff(before: string, after: string): LineDiffResult {
  const a = splitLines(before)
  const b = splitLines(after)

  // Trim shared prefix and suffix to keep the DP matrix tiny for typical edits.
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++
  }

  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--
    endB--
  }

  const lines: DiffLine[] = []
  let added = 0
  let removed = 0

  for (let i = 0; i < start; i++) {
    lines.push({ type: "context", text: a[i] })
  }

  const midA = a.slice(start, endA + 1)
  const midB = b.slice(start, endB + 1)
  const m = midA.length
  const n = midB.length

  if (m === 0 && n === 0) {
    return { lines, added: 0, removed: 0 }
  }

  if (m * n > MAX_LCS_CELLS) {
    // Fallback for very large diffs so we never stall the event loop.
    for (const text of midA) {
      lines.push({ type: "removed", text })
      removed++
    }
    for (const text of midB) {
      lines.push({ type: "added", text })
      added++
    }
  } else {
    const dp = new Uint32Array((m + 1) * (n + 1))
    const width = n + 1

    for (let i = m - 1; i >= 0; i--) {
      const rowOffset = i * width
      const nextRowOffset = (i + 1) * width
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1
        } else {
          const down = dp[nextRowOffset + j]
          const right = dp[rowOffset + j + 1]
          dp[rowOffset + j] = down >= right ? down : right
        }
      }
    }

    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        lines.push({ type: "context", text: midA[i] })
        i++
        j++
      } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
        lines.push({ type: "removed", text: midA[i] })
        removed++
        i++
      } else {
        lines.push({ type: "added", text: midB[j] })
        added++
        j++
      }
    }
    while (i < m) {
      lines.push({ type: "removed", text: midA[i] })
      removed++
      i++
    }
    while (j < n) {
      lines.push({ type: "added", text: midB[j] })
      added++
      j++
    }
  }

  for (let i = endA + 1; i < a.length; i++) {
    lines.push({ type: "context", text: a[i] })
  }

  return { lines, added, removed }
}

export function compactDiffLines(
  lines: DiffLine[],
  contextRadius = 3,
  maxLines = 200
): DiffLine[] {
  const keep = new Array<boolean>(lines.length).fill(false)

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type === "added" || lines[i].type === "removed") {
      const from = Math.max(0, i - contextRadius)
      const to = Math.min(lines.length - 1, i + contextRadius)
      for (let k = from; k <= to; k++) {
        keep[k] = true
      }
    }
  }

  const out: DiffLine[] = []
  let skipped = 0

  for (let i = 0; i < lines.length; i++) {
    if (keep[i]) {
      if (skipped > 0) {
        out.push({ type: "separator", text: `··· 省略 ${skipped} 行未改动内容 ···` })
        skipped = 0
      }
      out.push(lines[i])
      if (out.length >= maxLines) {
        const remaining = lines.length - i - 1
        if (remaining > 0) {
          out.push({
            type: "separator",
            text: `··· 其余 ${remaining} 行已折叠，可在右侧「变更」查看完整对比 ···`,
          })
        }
        break
      }
    } else {
      skipped++
    }
  }

  if (skipped > 0 && out.length < maxLines) {
    out.push({ type: "separator", text: `··· 省略 ${skipped} 行未改动内容 ···` })
  }

  return out
}
