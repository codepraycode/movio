import { useEffect, useState } from 'react'

// The Android app is published as GitHub Release assets (mobile/release.sh
// publish). "releases/latest/download/<file>" always serves the newest
// release, so the site never needs a redeploy when the app is updated.
export const RELEASES_PAGE = 'https://github.com/codepraycode/movio/releases/latest'
const LATEST_API = 'https://api.github.com/repos/codepraycode/movio/releases/latest'

/**
 * File names written by release.sh: movio-<version>-arm64.apk (most phones,
 * smaller) and movio-<version>-universal.apk (older 32-bit phones). Releases
 * before 1.2.0 used movio-arm64.apk / movio-universal.apk; both shapes match.
 * Keep in step with mobile/release.sh.
 */
const APK_MAIN = /^movio-(?:[0-9][0-9.]*-)?arm64\.apk$/
const APK_UNIVERSAL = /^movio-(?:[0-9][0-9.]*-)?universal\.apk$/

export type AppRelease =
    | { state: 'loading' }
    /** No release yet (or the repository isn't public yet): keep "coming soon". */
    | { state: 'none' }
    /**
     * A release exists. Details are missing when GitHub's API couldn't be asked
     * (it allows 60 lookups an hour per address, and students on one mobile
     * network can share an address): the download links still work then.
     */
    | {
          state: 'available'
          version?: string
          /** Direct file links. Missing when GitHub's API couldn't be asked:
           *  link to RELEASES_PAGE then (a file's name carries its version, so
           *  there is no fixed "latest" file link). */
          mainUrl?: string
          universalUrl?: string
          mainBytes?: number
          universalBytes?: number
      }

interface GithubRelease {
    tag_name: string
    assets: { name: string; size: number; browser_download_url: string }[]
}

// A found release is remembered for an hour per browser, so a busy day doesn't
// use up the API limit. "No release yet" is never remembered: a visitor who
// came before the first release must see it as soon as it's published.
// v2: entries now carry the file links (1.2.0 renamed the files by version).
const CACHE_KEY = 'movio.appRelease.v2'
const CACHE_MS = 60 * 60 * 1000

async function lookUpRelease(): Promise<AppRelease> {
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as {
            at: number
            release: AppRelease
        } | null
        if (
            cached &&
            cached.release.state === 'available' &&
            Date.now() - cached.at < CACHE_MS
        ) {
            return cached.release
        }
    } catch {
        // Unreadable cache (private mode, old format): just ask again.
    }

    let release: AppRelease
    try {
        const res = await fetch(LATEST_API, { headers: { Accept: 'application/vnd.github+json' } })
        if (res.status === 404) {
            release = { state: 'none' }
        } else if (!res.ok) {
            // Rate limited or GitHub trouble: we can't tell, so don't cache it.
            return { state: 'available' }
        } else {
            const data = (await res.json()) as GithubRelease
            const main = data.assets.find((a) => APK_MAIN.test(a.name))
            const universal = data.assets.find((a) => APK_UNIVERSAL.test(a.name))
            release = !main
                ? { state: 'none' } // a release without the app file isn't downloadable
                : {
                      state: 'available',
                      version: data.tag_name.replace(/^v/, ''),
                      mainUrl: main.browser_download_url,
                      universalUrl: universal?.browser_download_url,
                      mainBytes: main.size,
                      universalBytes: universal?.size,
                  }
        }
    } catch {
        return { state: 'available' } // offline or blocked: links may still work
    }

    try {
        if (release.state === 'available') {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), release }))
        } else {
            localStorage.removeItem(CACHE_KEY)
        }
    } catch {
        // Storage full or disabled: fine, we'll ask again next time.
    }
    return release
}

export function useAppRelease(): AppRelease {
    const [release, setRelease] = useState<AppRelease>({ state: 'loading' })
    useEffect(() => {
        let alive = true
        lookUpRelease().then((r) => alive && setRelease(r))
        return () => {
            alive = false
        }
    }, [])
    return release
}

/** "15.2 MB" */
export function formatSize(bytes?: number): string | null {
    if (bytes === undefined) return null
    return `${(bytes / 1_000_000).toFixed(1)} MB`
}
