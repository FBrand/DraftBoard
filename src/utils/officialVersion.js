/**
 * The two ways a personal chart and the official one meet.
 *
 * Nothing merges on its own, and that is a decision rather than an omission:
 * one analyst having a player where official has somebody else is a
 * disagreement, not a conflict, and a rule that picks a winner has the app
 * asserting an opinion nobody holds. So there are deliberate acts — publish,
 * take, fill the gaps — and the app never quietly reconciles anything.
 *
 * Written once, for both stages that keep a depth chart. The roster had these
 * functions first and free agency needs the same four; copying them would have
 * meant two copies of `playersNotIn`, whose first version was wrong in a way
 * nothing on screen would have shown (see the note there). One subtle
 * comparison, in one place.
 *
 * The stage injects its own `loadState`/`saveState` rather than being called by
 * them, because those two carry the guards that matter — an archived season is
 * not a workspace, a chart from a newer build is not overwritten, a chart with
 * no season has nowhere to go — and none of that should be restated here.
 */
import { readChart, writeChart, hasChart, hasOwnChart, readStamp, writeStamp, OFFICIAL } from '../data/depthChartStore';
import { maintains } from '../data/holding';
import { repository } from '../data/repository';
import { slotIdentity } from './formatName';
import { moveToClub } from './playerRegistry';
import { getSessionTeam } from './appSettings';

/**
 * Who may publish the official version.
 *
 * NOT the same question as who may edit a chart. A viewer edits his own chart
 * all day — that is the play-along, and `canEdit({ kind: 'stage' })` says yes to
 * him for exactly that reason. Publishing is a different act: it writes the one
 * version everybody else can adopt.
 *
 * The views were gating the publish button on `canEdit`, so a viewer was offered
 * it. The rules refuse him (measured), which means the only thing on offer was a
 * refusal — and a control that exists to fail is worse than no control, because
 * the person clicking it has been told he may.
 *
 * Only a signed-in expert publishes; where nobody can sign in, nobody does.
 */
export const canPublish = () => repository.isExpert();

/**
 * How two charts are compared, player by player.
 *
 * The player id where a slot carries one, the shown name otherwise — the same
 * order of preference the roster uses everywhere else, and it matters here
 * because two charts written at different times may have resolved the same man
 * with and without an id.
 *
 * The first version of this read `slotIdentity(slot).name`, which does not
 * exist — that function returns displayName/suffix/nameColor. So every
 * comparison was undefined against undefined, nobody was ever found displaced,
 * and taking the official chart would have dropped players exactly as a plain
 * replacement does. Silently. The unit test caught it; no screen would have.
 */
const slotKey = (slot) => {
    if (!slot) return null;
    if (slot.playerId) return `id:${slot.playerId}`;
    const shown = slotIdentity(slot).displayName;
    return shown ? `name:${shown.toLowerCase()}` : null;
};

/** Every slot in a chart, wherever it sits: on the depth chart, IR, or cut. */
function everySlot(chart) {
    return [
        ...Object.values(chart?.depthChart ?? {}).flatMap(slots => slots ?? []),
        ...(chart?.reserve ?? []),
        ...(chart?.cuts ?? []),
    ];
}

/** The players a chart has on the team: depth chart and reserve, not the cuts. */
const onTheTeam = chart => everySlot({ ...chart, cuts: [] }).map(slot => slot?.playerId).filter(Boolean);

/**
 * Everybody in `from` who is nowhere in `to`, as slots ready for the cuts.
 *
 * BOTH sides are scanned whole — depth chart, injured reserve and cut panel.
 *
 * The first version of this compared `slotIdentity(slot).name`, a field that
 * does not exist, so nobody was ever found displaced. The second scanned only
 * `from.depthChart`, which is worse in a quieter way: adopting official replaces
 * the whole state, so a player on the adopter's INJURED RESERVE whom official
 * does not carry was neither kept nor cut. He was gone, and countDisplaced
 * undercounted by exactly that set — so the confirmation said a number lower
 * than the real loss. SPEC.md §6 calls players disappearing with nothing saying
 * which the one version of this that must not ship, and it shipped for the
 * reserve zone. The suite that caught the first bug compared depth-chart slots
 * and never built a reserve.
 */
function playersNotIn(from, to) {
    const held = new Set();
    everySlot(to).forEach(sl => { const k = slotKey(sl); if (k) held.add(k); });

    const out = [];
    const seen = new Set();
    everySlot(from).forEach(sl => {
        const k = slotKey(sl);
        if (!k || held.has(k) || seen.has(k)) return;
        seen.add(k);
        out.push(sl);
    });
    return out;
}

/**
 * @param {object} cfg
 * @param {string} cfg.stage         the chart key, 'rosterState' or 'fa_state_v1'
 * @param {() => string|null} cfg.seasonId
 * @param {() => object|null} cfg.loadState   this person's chart, with its guards
 * @param {(state: object) => void} cfg.saveState
 * @param {(state: object) => object|null} cfg.migrate
 * @param {number} cfg.version
 * @param {boolean} [cfg.isRoster]  it has a practice squad, and its reserve is injured reserve
 */
export function createOfficialVersion({ stage, seasonId, loadState, saveState, migrate, version, isRoster = false }) {
    /** Official, except that whoever I have injured stays injured. */
    function around(official, mine) {
        const injured = isRoster ? (mine?.reserve ?? []).filter(Boolean) : [];
        if (!injured.length) return official;
        const keys = new Set(injured.map(slotKey));
        const free = slot => (slot && keys.has(slotKey(slot)) ? null : slot);
        return {
            ...official,
            depthChart: Object.fromEntries(Object.entries(official.depthChart ?? {})
                .map(([row, slots]) => [row, (slots ?? []).map(free)])),
            reserve: [...(official.reserve ?? []).filter(free), ...injured],
            cuts: (official.cuts ?? []).filter(free),
        };
    }

    /**
     * The official chart — what the show says, as opposed to what I would do.
     *
     * Null when nobody has published one, which is not an empty chart: the
     * first tells a screen there is nothing to take, the second that what it
     * would take is empty.
     */
    function loadOfficial() {
        try {
            const sid = seasonId();
            if (!sid || !hasChart(stage, sid, OFFICIAL)) return null;
            return migrate({ version, ...readChart(stage, sid, OFFICIAL) });
        } catch { return null; }
    }

    /** Whether what I am looking at is mine, or official for want of one. */
    const isOwn = () => {
        const sid = seasonId();
        return !!sid && hasOwnChart(stage, sid);
    };

    /** Who published official, and when. Null where nobody has. */
    const officialStamp = () => {
        const sid = seasonId();
        return sid ? readStamp(stage, sid) : null;
    };

    /**
     * Publishes my chart as the official one.
     *
     * The caller is expected to have asked first: this overwrites whatever
     * another expert published, and a chart that changed under somebody with no
     * way to see who did it is the failure this project keeps repeating. Hence
     * the stamp, which is the reason this is a function and not an argument to
     * saveState.
     */
    function publishOfficial(state = loadState()) {
        const sid = seasonId();
        // Checked here as well as at the call site: this is the door, and a
        // second caller would otherwise inherit only the rules' refusal.
        if (!sid || !state || !canPublish() || !maintains(sid, stage)) return false;
        writeChart(stage, sid, { ...state, version }, OFFICIAL);
        writeStamp(stage, sid);
        // The official roster says who is on the team, and the team is the maintainer's.
        if (isRoster) moveToClub(onTheTeam(state), getSessionTeam());
        return true;
    }

    /**
     * Takes official as mine, keeping everybody I would otherwise lose.
     *
     * Anybody in my chart who is not in official goes to the CUT PANEL rather
     * than disappearing. That is the difference between adopting a state and
     * losing an afternoon's work — a plain replacement is the one version of
     * this that must not ship, because the players simply vanish and nothing
     * says which ones.
     */
    function adoptOfficial() {
        const published = loadOfficial();
        if (!published) return null;

        const mine = loadState();
        const official = around(published, mine);
        const displaced = mine ? playersNotIn(mine, official) : [];
        // Official's placements, official's reserve, and a cut panel holding
        // both lists — because replacing the whole state means my own cut panel
        // would go too, and a player I had already cut is still a player I had.
        saveState({
            ...official,
            cuts: [...(official.cuts ?? []), ...displaced],
        });
        return { adopted: true, displaced: displaced.length };
    }

    /**
     * Fills my empty spots from official, touching nothing I have placed.
     *
     * Position by position, whoever official has furthest left and I have
     * nowhere comes in first (SPEC §6). Safe to run again whenever official moves.
     */
    function fillFromOfficial() {
        const published = loadOfficial();
        const mine = loadState();
        if (!published || !mine) return null;
        const official = around(published, mine);

        const held = new Set(everySlot(mine).map(slotKey));
        const rows = [...(mine.positionConfig?.offense ?? []), ...(mine.positionConfig?.defense ?? [])];
        const next = { ...mine, depthChart: { ...mine.depthChart } };
        let filled = 0;
        Object.entries(official.depthChart ?? {}).forEach(([rowId, slots]) => {
            const row = [...(next.depthChart[rowId] ?? [])];
            const on53 = rows.find(r => r.id === rowId)?.slots53 ?? 1;
            const waiting = (slots ?? []).filter(slot => slot && !held.has(slotKey(slot)));
            for (let i = 0; waiting.length && i < Math.max(on53, slots.length); i += 1) {
                if (row[i] || (i >= on53 && !slots[i])) continue;
                const slot = waiting.shift();
                const zone = i < on53 ? '53' : isRoster && i < on53 + 3 ? 'ps' : 'r';
                row[i] = typeof slot === 'string' ? slot : { ...slot, zone };
                held.add(slotKey(slot));
                filled += 1;
            }
            next.depthChart[rowId] = Array.from(row, slot => slot ?? null);
        });

        if (filled) saveState(next);
        return { filled };
    }

    /**
     * How many players taking official would move to the cut panel.
     *
     * For the confirmation to be able to say so. A dialog that warns about
     * losing work without saying how much is the kind of warning people learn
     * to click through.
     */
    function countDisplaced() {
        const published = loadOfficial();
        const mine = loadState();
        if (!published || !mine) return 0;
        return playersNotIn(mine, around(published, mine)).length;
    }

    return {
        loadOfficial, isOwn, officialStamp, publishOfficial, adoptOfficial,
        fillFromOfficial, countDisplaced,
    };
}

/** What taking the official chart will do, said before it is done. */
export const adoptQuestion = (stageLabel, displaced) => `Your ${stageLabel} is replaced by the official one. ${displaced
    ? `${displaced} player${displaced === 1 ? '' : 's'} you have who the official ${stageLabel} does not carry move to the cut panel — nobody is deleted.`
    : 'Nobody you have is lost.'}`;
