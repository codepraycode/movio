import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Page } from '../components/ui/Page'
import { Section } from '../components/ui/Section'

// What each remote check does on a TapTrace unit (firmware 12), what the person at the box sees
// and hears, and what the unit says on the console. The console lines are copied from the
// firmware (src/stages/fw12_reader): keep them in step when the firmware changes.

interface Check {
    name: string
    button: string
    what: string
    atTheBox: string[]
    console: string[] // example lines, without the command number
    meaning: string[]
}

const CHECKS: Check[] = [
    {
        name: 'Status',
        button: 'Check status',
        what: 'One line with everything the unit knows about itself. Safe at any time, also during a trip.',
        atTheBox: ['Nothing changes.'],
        console: [
            'fw 12.1, up 5321 s, registered ready, trip no, queue 0, signal 18, sats 9 used / 14 seen, hdop 1.1, fix yes, GPS restarts 0, GPS data losses 0, connection drops 1, modem restarts 0, nfc 520 checks per 10 s, PN532 restarts 0, last restart power-on, brownouts 0, lines dropped 0, records dropped 0',
        ],
        meaning: [
            'signal: 0–31, higher is better; 99 = unknown. On the bench it was about 19–31 (−75 to −48 dBm).',
            'nfc checks per 10 s: about 500–600 on the bench (about 59 per second); 0 means the card reader is stuck.',
            'GPS restarts, GPS data losses, PN532 restarts and modem restarts above 0 point at a loose wire or a weak supply (see the fault watch below).',
            'brownouts above 0: the ESP32’s own 5 V dipped (power bank or cable).',
        ],
    },
    {
        name: 'GPS check',
        button: 'GPS check · 5 / 10 min',
        what: 'Finds out whether the unit gets a satellite fix: satellites seen, satellites used, accuracy (HDOP) and the position. If no fix comes, it also shows whether the GPS itself is healthy (power and data wire), the usual hidden reason. Run it with the box where it will be used, lid closed, under open sky.',
        atTheBox: [
            'White: blinks N times every 5 s, N = most satellites seen so far (up to 9).',
            'Green: on = position fix now; slow blink = had a fix and lost it.',
            'Three long beeps at the first fix, then two quick beeps every 30 s while it holds (normal pitch: good news).',
            'LOW-pitched beeps are power problems, never fix sounds: one long low beep + red on for 3 s = the GPS restarted (its power dipped, and the search starts again); three short low beeps = no data from the GPS for 3 s (red then blinks every 2 s).',
            'A tapped card gives a long beep and is not sent (it is a check, not service).',
        ],
        console: [
            'GPS check for 10 min: white blinks = most satellites seen, …',
            'ESP32 last started because of: power-on (brownouts so far 0)',
            'in view 7, used 0, fix no | data 10 reports, 0 bad in 10 s',
            'FIX 144 s into the check (150 s after power-on)',
            'in view 14, used 9, hdop 1.1, fix yes 7.288400,5.150500 | data 10 reports, 0 bad in 10 s',
            '!!! GPS RESTARTED (#1) - its power dipped. What was just touched?',
            '!!! NO DATA from the GPS (#1) - power or the GPS TX -> G16 wire',
            'GPS data back',
            'RESULT after 600 s: first fix 144 s into the check; most satellites in view 16, most used 10, best hdop 0.9',
            'RESULT position 7.288400,5.150500',
            'RESULT power: GPS restarts 0, GPS data lost 0 (0 and 0 = power was clean)',
            'gps check ended: time is up',
        ],
        meaning: [
            'When the check ends (time up, Stop, or a trip starts) the unit sends its RESULT lines, the same summary as the 05f field test: first fix, most satellites, best HDOP, position, and power events during the check.',
            'The result comes first: “fix yes” with “used” of 4 or more is a position; a smaller HDOP is more accurate (best on the bench: 0.9).',
            'No fix? Read the part after “|”. About 10 reports per 10 s with 0 bad = the GPS and its data wire are fine, so the cause is the sky or the antenna.',
            'Data fine but “in view 0” for many minutes under open sky: the antenna (its plug, cable or position), not the wiring.',
            'Few reports, bad sentences, “NO DATA”, or restart and loss counts after the “;”: power or wiring, which stops a fix whatever the sky.',
            '“ESP32 last started because of: brownout”: the unit’s own supply dipped (power bank or cable).',
            'Satellites in view but “used 0” for a long time: weak signal; move the antenna away from the LTE antenna and metal.',
            'GPS restarts or data losses while someone gently wiggles a wire: that wire or its supply is the fault.',
            'On the bench the first fix in the open took 144 s; after a restart with power kept it took 4 s.',
        ],
    },
    {
        name: 'NFC check',
        button: 'NFC check · 5 / 10 min',
        what: 'Shows how well cards are read: each card’s arrival and departure, how fast it was read and how steadily it was seen. Use it to find the best tap spot on the lid.',
        atTheBox: [
            'Green stays on while a card is in range: slide a card over the lid to find where it reads.',
            'A short beep for each card that arrives.',
            'Red on for a second + one long LOW beep: the card reader (PN532) stalled or stopped answering and was restarted.',
            'Cards are read but not sent: nobody is charged.',
        ],
        console: [
            'NFC check for 10 min: green stays on while a card is in range, …',
            'ARRIVE C137606A read in 21 ms',
            'LEAVE C137606A present 1840 ms, seen in 88 of 90 checks (97%)',
            'last 10 s: 512 checks, 90 reads; PN532 restarts since start-up 0',
            '!!! PN532 RESTARTED (#1): card checks stalled (1030 ms)',
            '!!! PN532 still not answering (attempt 10) - its I2C wires (G21/G22) or 3.3 V',
            'PN532 answering again (attempt 12)',
        ],
        meaning: [
            '“seen in” close to 100% = a good tap spot; low values = the card is at the edge of the reader’s range.',
            'Read times around 20 ms are normal.',
            '0 checks in 10 s, or PN532 restarts while someone wiggles a wire: the I2C wires (SDA G21, SCL G22) or the reader’s 3.3 V.',
        ],
    },
    {
        name: 'Retune NFC',
        button: 'Retune NFC',
        what: 'Re-measures the fastest card-reader settings that still work, as at start-up. Keep cards away from the lid while it runs (about a second).',
        atTheBox: ['Nothing to see; card reading pauses for about a second.'],
        console: [
            'tuning check speed (keep cards away)...',
            '  r2 t100 w25 k100 -> 19 ms per check',
            'chosen r2 t100 w25 k100: 19 ms per check (about 53 checks per second)',
        ],
        meaning: [
            'Use it after the reader was moved or rewired, or when the NFC check shows slow checks.',
        ],
    },
    {
        name: 'Lights and sound test',
        button: 'Test lights and sound',
        what: 'Each light and each sound once, one per second, so someone at the box can confirm they all work.',
        atTheBox: [
            'Green, red, white in turn, then: fast double beep, long beep, one beep, three beeps, and the low-pitched power alarm.',
        ],
        console: [
            'green LED on',
            'red LED on',
            'white LED on',
            'sound: card queued (fast double beep)',
            'sound: problem (long beep)',
            'sound: trip started (1 beep)',
            'sound: trip ended (3 beeps)',
            'sound: power alarm (one long LOW beep)',
            'test check ended: finished',
        ],
        meaning: [
            'A line with no matching light or sound at the box: that LED or the buzzer (or its wire) is faulty.',
        ],
    },
    {
        name: 'Stop',
        button: 'Stop',
        what: 'Ends the check that is running. Lights go back to normal.',
        atTheBox: ['Lights return to their everyday meaning.'],
        console: ['gps check ended: stopped'],
        meaning: [
            'The line above is said by the check that was stopped, under that check’s own number. Stop itself adds nothing: its row in Recent checks goes Sent, then Done.',
            'With nothing running the unit answers “no check running”.',
        ],
    },
    {
        name: 'Restart',
        button: 'Restart',
        what: 'The unit sends what it still has waiting, then switches itself off and on. It is unreachable for a minute or so.',
        atTheBox: ['All lights off, then the start-up beep.'],
        console: [],
        meaning: [
            'A restart says nothing on the console: its row in Recent checks goes straight to Done, and the unit is then offline for a minute or so. Check status afterwards: last restart should read “software”.',
        ],
    },
]

// Always on, whatever check runs. The counts are in the Status line.
const WATCH: { part: string; fault: string; cause: string; during: string }[] = [
    {
        part: 'GPS',
        fault: 'Restarted (it printed its start-up banner)',
        cause: 'Its 5 V dipped: the GPS VCC/GND wires or the 5 V rail',
        during: 'GPS check: red for 3 s + one long low beep, line at once',
    },
    {
        part: 'GPS',
        fault: 'No data for 3 s',
        cause: 'Power, or the GPS TX → G16 wire',
        during: 'GPS check: three short low beeps, red blinking every 2 s, line at once; “GPS data back” when it returns',
    },
    {
        part: 'Card reader (PN532)',
        fault: 'Checks stalled or it stopped answering, restarted',
        cause: 'The I2C wires (G21/G22), the pull-ups, or its 3.3 V',
        during: 'NFC check: red for 1 s + one long low beep, line at once; a line when it answers again',
    },
    {
        part: 'Modem (SIM7070G)',
        fault: 'Restarted or found switched off',
        cause: 'Its own 5 V supply (USB cable, power bank) or the PWRKEY wire',
        during: 'Any check: one long low beep. A “-” line, sent once it is back online',
    },
    {
        part: 'Network',
        fault: 'Connection dropped',
        cause: 'Signal, the data session or the broker (not wiring)',
        during: 'Always: “back online after N s offline: <reason>” when it reconnects',
    },
]

// The tags the console puts on a row (components/fleet/console-log.ts decides which).
const LEVELS: { tag: string; what: string; example: string }[] = [
    {
        tag: 'ALARM',
        what: 'The unit’s fault watch: a part restarted or went silent.',
        example: 'GPS RESTARTED (#1) - its power dipped',
    },
    {
        tag: 'ERROR',
        what: 'A check the unit refused or that failed.',
        example: 'gps failed: trip running',
    },
    {
        tag: 'WARN',
        what: 'Worth a look, not a fault: the connection was lost and came back.',
        example: 'back online after 38 s offline: …',
    },
    {
        tag: 'RESULT',
        what: 'The summary a check sends when it ends.',
        example: 'position 7.288400,5.150500',
    },
    {
        tag: 'OK',
        what: 'Something was found or recovered.',
        example: 'FIX 4 s into the check · GPS data back',
    },
    {
        tag: 'INFO',
        what: 'Anything else the unit said, for example each card in an NFC check.',
        example: 'ARRIVE C137606A read in 21 ms',
    },
    {
        tag: 'SAMPLE',
        what: 'A reading the unit repeats every 10 s during a check.',
        example: 'in view 7, used 0, fix no | …',
    },
    {
        tag: 'STATUS',
        what: 'The one-line status, split into parts.',
        example: 'fw 12.3 · up 5321 s · queue 0 · …',
    },
    {
        tag: 'RUN',
        what: 'A check starting or ending: the unit’s own start and end lines, and the “sent” and “finished” rows (italic) the dashboard adds.',
        example: 'GPS check (10 min) finished',
    },
]

function Console({ lines }: { lines: string[] }) {
    if (lines.length === 0) {
        return (
            <p className="bg-surface-container text-on-surface-variant rounded-xl px-4 py-3 text-xs">
                Nothing: this check says nothing on the console.
            </p>
        )
    }
    return (
        <div className="bg-surface-container overflow-x-auto rounded-xl px-4 py-3 font-mono text-xs leading-relaxed">
            {lines.map((l, i) => (
                <p key={i} className="whitespace-pre">
                    <span className="text-on-surface-variant">#12 </span>
                    {l}
                </p>
            ))}
        </div>
    )
}

function List({ items }: { items: string[] }) {
    return (
        <ul className="list-disc space-y-1 pl-5 text-sm">
            {items.map((t) => (
                <li key={t}>{t}</li>
            ))}
        </ul>
    )
}

export default function ChecksGuide() {
    return (
        <Page
            narrow
            title="TapTrace checks guide"
            description="What each remote check does, what the person at the box sees and hears, and what the unit answers."
            action={
                <Link
                    to="/fleet?tab=units"
                    className="text-primary inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
                >
                    <ArrowLeft className="size-4" /> Fleet
                </Link>
            }
        >
            <Section title="How checks work">
                <div className="space-y-2 text-sm leading-relaxed">
                    <p>
                        Open a registered unit from <strong>Fleet › TapTrace units</strong> and
                        choose its <strong>Checks</strong> tab. A command reaches only a unit that
                        is online and runs firmware 12; nothing is saved for later.
                    </p>
                    <List
                        items={[
                            'Every check shows as a row in Recent checks that goes Sent, Running, Done. The console adds a “sent” row and a “finished” row (in italics) around what the unit said. If the unit refuses, the console shows an ERROR row such as “gps failed: trip running” (other reasons: “busy gps”, “out of service”, “unknown”).',
                            'GPS check, NFC check, Retune and the test run one at a time and only between trips. They end by themselves after their minutes.',
                            'Pressing the trip button ends a running check, so a check can never swallow real boardings.',
                            'Each line shows the number of the check it belongs to (#12 in the examples). A line with “—” instead was not asked for (for example “back online after …”).',
                            'Console lines travel after waiting taps and trips, at most one per second, so on 2G they can arrive a few seconds late.',
                        ]}
                    />
                </div>
            </Section>

            <Section
                title="Reading the console"
                description="One row per line, oldest at the top, newest at the bottom. Times are in your time zone."
                flush
            >
                <table className="w-full text-left text-sm">
                    <thead className="text-on-surface-variant border-outline-variant border-y text-xs">
                        <tr>
                            <th className="px-5 py-2 font-medium">Tag</th>
                            <th className="px-3 py-2 font-medium">What the row is</th>
                            <th className="px-5 py-2 font-medium">Example</th>
                        </tr>
                    </thead>
                    <tbody className="divide-outline-variant divide-y">
                        {LEVELS.map((l) => (
                            <tr key={l.tag} className="align-top">
                                <td className="px-5 py-2 font-mono text-xs font-semibold">
                                    {l.tag}
                                </td>
                                <td className="px-3 py-2">{l.what}</td>
                                <td className="px-5 py-2 font-mono text-xs">{l.example}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="px-5 pt-3 pb-5">
                    <List
                        items={[
                            'The number (#12) is the check the row belongs to. Click it to see only that check; click a row in Recent checks for the same.',
                            'Filters: All, Key events (hides the SAMPLE rows that repeat every 10 s) and Alerts (ALARM, ERROR, WARN and checks that failed or got no answer). Search looks inside the text.',
                            'The console follows the newest row. Scroll up to read; “N new lines” brings you back.',
                            'Copy and Download use the rows you are looking at, one line each: date, time, check, tag, text. Clear only empties your screen; the server keeps the last 500 lines per unit and “Show cleared” brings them back.',
                            'In a STATUS row, a part with a yellow background is not what a healthy unit shows (a restart, a loss, a brownout, dropped records, a stuck card reader).',
                        ]}
                    />
                </div>
            </Section>

            <Section
                title="Finding a loose wire (two people)"
                description="The idea of the bench wiggle test, done remotely."
            >
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                    <li>
                        The operator starts the check for the part in question (GPS check or NFC
                        check) and watches the console.
                    </li>
                    <li>
                        At the box, with power on, gently move <strong>one wire at a time</strong>{' '}
                        with a plastic stick (never metal) and listen.
                    </li>
                    <li>
                        A long beep or three beeps right after touching a wire marks that wire. The
                        console line names what happened.
                    </li>
                    <li>
                        Fix one thing at a time, then run the same check again to confirm the counts
                        stay at 0.
                    </li>
                </ol>
            </Section>

            <Section
                title="Fault watch (always on)"
                description="The unit watches each part all the time. Faults are counted even when no check runs (see the Status line). A GPS check alarms for the GPS and an NFC check for the card reader; the modem’s power alarm sounds in any check (it has no check of its own). The console line names the part. Alarm sounds are low-pitched, so they are never mistaken for the normal sounds."
                flush
            >
                <table className="w-full text-left text-sm">
                    <thead className="text-on-surface-variant border-outline-variant border-y text-xs">
                        <tr>
                            <th className="px-5 py-2 font-medium">Part</th>
                            <th className="px-3 py-2 font-medium">Fault</th>
                            <th className="px-3 py-2 font-medium">Usual cause</th>
                            <th className="px-5 py-2 font-medium">How it is announced</th>
                        </tr>
                    </thead>
                    <tbody className="divide-outline-variant divide-y">
                        {WATCH.map((w) => (
                            <tr key={w.part + w.fault} className="align-top">
                                <td className="px-5 py-2 font-medium">{w.part}</td>
                                <td className="px-3 py-2">{w.fault}</td>
                                <td className="px-3 py-2">{w.cause}</td>
                                <td className="px-5 py-2">{w.during}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Section>

            {CHECKS.map((c) => (
                <Section key={c.name} title={c.name} description={`Button: ${c.button}. ${c.what}`}>
                    <div className="grid gap-4 lg:grid-cols-2">
                        <div className="space-y-4">
                            <div>
                                <h3 className="mb-1.5 text-xs font-semibold tracking-wide uppercase">
                                    At the box
                                </h3>
                                <List items={c.atTheBox} />
                            </div>
                            <div>
                                <h3 className="mb-1.5 text-xs font-semibold tracking-wide uppercase">
                                    Reading the answer
                                </h3>
                                <List items={c.meaning} />
                            </div>
                        </div>
                        <div className="min-w-0">
                            <h3 className="mb-1.5 text-xs font-semibold tracking-wide uppercase">
                                Console lines (example)
                            </h3>
                            <Console lines={c.console} />
                        </div>
                    </div>
                </Section>
            ))}
        </Page>
    )
}
