/**
 * Workflow tag -> SPEC headings, guide heading ids, source files, and the test files outside golive.
 * check.mjs fails when something here no longer exists, or a source file is in no tag.
 * Names are without folder or extension where that is unambiguous.
 */
const c = n => n.split(' ').filter(Boolean).map(x => `src/components/${x}.jsx`);
const u = n => n.split(' ').filter(Boolean).map(x => `src/utils/${x}.js`);
const d = n => n.split(' ').filter(Boolean).map(x => `src/data/${x}.js`);
const h = n => n.split(' ').filter(Boolean).map(x => `src/hooks/${x}.js`);
const x = n => n.split(' ').filter(Boolean).map(x => `src/hooks/${x}.jsx`);
const fast = n => n.split(' ').filter(Boolean).map(t => `tests/fast/${t}.spec.js`);
const shared = n => n.split(' ').filter(Boolean).map(t => `tests/shared/${t}.spec.js`);
const rules = n => n.split(' ').filter(Boolean).map(t => `tests/rules/${t}.test.js`);
const unit = n => n.split(' ').filter(Boolean).map(t => `tests/unit/${t}.test.js`);

/** Used everywhere: a change here means every test. */
export const ALL = [
    ...d('repository firebaseAdapter layeredAdapter memoryAdapter backend firebaseApp fieldNames docSet paths types storagePrefix'.replace(' paths', '')),
    ...u('playerRegistry permissions auth'),
    'src/App.jsx', 'src/components/Dialogs.jsx', 'src/main.jsx', 'src/index.css', 'src/constants.js', 'firestore.rules', 'index.html', 'vite.config.js',
];

export const TAGS = {
    navigation: {
        spec: ['1. What it is for', '2. The stages', '9. Everywhere'], guide: ['basics'],
        src: [...c('HelpModal Menu ErrorBoundary'), 'src/utils/renderGuide.jsx', ...u('helpDoc appLinks formatName'), ...h('useIsMobile useUrlParam useEscapeKey'), 'public/USER_GUIDE.md', 'public/manifest.webmanifest'],
        other: [...fast('activeTabVisible core help layout modalReach'), ...shared('help sameBars visibilityStyle'), ...unit('helpDoc helpRender settingsAndLinks gridLayout')],
    },
    'sign-in': {
        spec: ['6. Multiple experts', 'Who can do what', 'Admins', '12.2 Accounts: yes, unless it is the local version'], guide: ['admin', 'who'],
        src: [...c('SessionUser ManageExpertsModal DataProblems'), ...d('identityReady sessionRecords who publisher'), ...u('people roles session sessionIds ids'), ...h('useManageMenu').map(f => f + 'x')],
        other: [...shared('adminWrites claimRevoked displayName signOut whoMayEdit revokedLead'), ...rules('adminAttack person rulesReview rules'.replace(' person', '')), ...unit('adminMessages displayName firebaseAuth session sessionIds permissions ids expertVsViewer')],
    },
    saving: {
        spec: ['9. Everywhere', 'Working together'], guide: ['work'],
        src: [...c('SyncStatus Toast'), ...d('savedQueue writeErrors landed holding device deviceStore indexedBacking everything settingsBinding'), ...u('sync appStorage'), ...h('useStoreChanges useStoreNotices')],
        other: [...fast('storageFull writeRefused'), ...shared('heldTwice offlineRead offlineSend openPage recoverInPlace sharedBackend startGaps onlyLooking'), ...rules('adapter appWrites writePath'), ...unit('adapterMerge deviceStore docSet everything firebaseAdapter layeredAdapter layeredReads layering pageHide persistStart publisher queueElsewhere queueOwner readyAfterWrite retryQueue unsent beforeLeaving storagePrefix storeAdapter unacknowledgedWrite writeErrors writeFailure writePoints writeRaces rulesCoverage backend fieldNames paths noUndefinedWritten readBudget readBudgetDocuments workflowRepro')],
    },
    'player-card': {
        spec: ['3. Players, boards and opinions', 'Tags', 'The player card', '12.1 Position: global base, per-board override', '12.7 Remarks group Kind → Author → Year'], guide: ['basics', 'who'],
        src: [...c('PlayerCard PlayerInfoModal CandidateCard PositionInput card/Admin card/Facts card/Identity card/Placement card/Remarks'), ...u('evaluations athleticMatrix playerKey playerTags cardBoards positionTaxonomy playerWork'), 'src/components/card/fields.js', ...h('useMyRemarks usePlayerTags')],
        other: [...fast('addedRemarks candidateCard correctedName remarksByAuthor playerRecords onlyLooking'), ...shared('tagsFresh'), ...unit('addedRemarks evaluationIdentity openEvaluations remarkStorage usePlayerTags kcEvaluations entryDocumentShape playerForm positionTaxonomy cardBoards')],
    },
    'add-players': {
        spec: ['4. Adding players', '8. Positions'], guide: ['who'],
        src: [...c('AddProspectsModal ImportModal ImportReview PlayerReview UnrankedModal'), ...u('reviewRow matchPlayer nameMatcher prospects seasonPlayers'), ...d('prospectStore boardPool')],
        other: [...fast('addKnownPlayer addPlayers addPlayersRows bigImport importReview importSummary namesakes noNewRecords positionSuggest readdRemoved reviewBugs reviewList'), ...unit('matchPlayer nameMatcher prospectCsv prospects reviewRow playerRegistry registryBatch registryDuplicates onePlayerOneRecord')],
    },
    merge: {
        spec: ['12.5 Two position tables, and compatibility defines merges'], guide: ['scouting'],
        src: c('MergeDuplicate'),
        other: [...fast('removePlayer deleteProtection'), ...unit('mergedPick crossBoardIdentity boardIdentity')],
    },
    ranking: {
        spec: ['Scouting', '3. Players, boards and opinions'], guide: ['scouting'],
        src: [...c('ScoutingView ScoutingLeftPanel ScoutingGroupedList ScoutingControls BoardDnd BoardZoom CenterBoard'), ...u('boardRanking boardEdits grouping scoutingState'), ...h('useScoutingLayout useBoardRankings useBoardPlayers useScoutingBoards'), ...d('boardEntries')],
        other: [...fast('boardPlacements boardZoom cutoffs'), ...unit('boardRanking boardEdits boardEntries grouping draftFacts')],
    },
    boards: {
        spec: ['Boards and ownership', '12.3 Rolling over creates a board per author'], guide: ['scouting', 'scouting-experts'],
        src: [...c('BoardSwitcher CreateBoardModal MaintainerControl'), ...u('boardRegistry records officialBoards boardPlayers boardFolder'), ...h('useBoardChoice useBoardUndo useBoardAccess'), ...x('useBoardMenu useMaintainer')],
        other: [...fast('deleteBoard newBoard renameBoard fullFolder'), ...shared('boardCopy boardSwitch claimAgain maintainers privateBoardsLive scoutingBar'), ...rules('boardCopy frozenBoard maintainerAttack maintainers privateBoards wholeBoard'), ...unit('boardCopy boardFolder boardPlayers boardVisibility boardsAndInit deleteBoard officialBoards viewerBoards')],
    },
    'chart-drag': {
        spec: ['Free Agency', 'Roster (cutdown)', '12.4 Free Agency is the extended offseason roster', '8. Positions'], guide: ['fa', 'roster'],
        src: [...c('DepthChartGrid FreeAgencyView RosterView SettingsModal LineupMatrix'), ...u('chartState chartEdits faState rosterState positionTaxonomy'), ...h('useUndoableState'), ...d('depthChartStore stageStore')],
        other: [...fast('columnOrder dropAim irActivation noRowToCuts touchDrag lineupMatrix'), ...unit('activateFromReserve chartEdits fullRowFamily lineup ownRowsFirst positionNeed rosterRows slotArrival slotIdentity specialistSpot')],
    },
    'chart-rows': {
        spec: ['Roster (cutdown)'], guide: ['fa', 'roster'],
        src: [...c('DepthChartGrid FreeAgencyView RosterView'), ...u('chartState chartEdits')],
        other: unit('chartEdits rosterRows'),
    },
    'chart-versions': {
        spec: ['Every stage is personal, and one of them is official', 'Taking the official version, without losing your own', 'What carries forward'], guide: ['fa', 'fa-experts', 'roster-experts', 'roster-sync'],
        src: [...c('ChartSelector OfficialBar MaintainerControl ViewedChart'), ...u('officialVersion sharedCharts openCharts rosterSync'), ...x('useMaintainer'), ...d('depthChartStore')],
        other: [...fast('officialRoster archivedRoster'), ...shared('chartSelector liveCharts officialChoice officialClosed officialUntouched'), ...rules('maintainerAttack maintainers'), ...unit('chartScope chartVersion officialChart officialFa fillBlanksOnly syncFromFaRow syncOwnSignings syncRows rosterSync')],
    },
    files: {
        spec: ['7. Data in and out'], guide: ['csv'],
        src: [...u('csvFile csvUtils boardCsv boardImport dataParser rosterImport rosterList download exportBoard'), ...x('useRosterFiles'), ...d('csv/adapter csv/compile csv/duplicates csv/identity csv/list csv/visitor')],
        other: [...fast('masterFile pasteChart udfaImport loadPicks'), ...unit('boardCsv boardImport csvFormulas csvQuoting csvRoundTrip draftSessionCsv importAnyCsv rosterImport rosterList')],
    },
    draft: {
        spec: ['Draft', 'Undoing a draft'], guide: ['draft'],
        src: [...c('DraftView TopPanel_Draft BottomPanel LeftPanel RightPanel PicksModal CenterBoard CandidateCard UnrankedModal BoardDnd BoardZoom'), ...u('draftMoves draftPhase draftReconcile pickJoin picksImport team'), ...h('useDraftState'), ...d('draftStore ownDraft'), 'public/chiefs_tomahawk_chop.mp3', 'public/nfl-draft-chime.mp3'],
        other: [...fast('archivedDraft doubleClickDraft draftComplete draftOffBoard phoneDraftHold pickAtOnce pickRound swapPick undoPicks loadPicks'), ...shared('pickField ownDraft ownDraftEdges'), ...rules('ownDraft pickAttack'), ...unit('draftUnread draftMoves draftPhase draftFacts latestDraftPick ownDraft pickJoin pickStaysPrivate picksImport reconcileDraft team')],
    },
    'draft-lead': {
        spec: ['The lead drafter', 'Following a draft, or not'], guide: ['draft-experts'],
        src: [...c('LeadControl DraftView'), ...d('draftStore publisher')],
        other: [...shared('leadRecords leadTeam twoLeadPages revokedLead showIsAdmins'), ...rules('showTeam pickAttack'), ...unit('draftLead')],
    },
    udfa: {
        spec: ['UDFA'], guide: ['udfa', 'udfa-experts'],
        src: [...c('UdfaView'), ...u('udfaList')],
        other: [...fast('udfaImport'), ...unit('udfaList')],
    },
    seasons: {
        spec: ['5. Seasons'], guide: ['seasons'],
        src: [...c('SeasonModal'), ...u('seasons seasonChange seasonInit sharedSettings'), ...d('setupStore adoptWork')],
        other: [...fast('newSeason2027 rolloverYear seasonYear'), ...shared('seasonChoice seasonTwoExperts viewerSeason'), ...rules('seasonMembers'), ...unit('seasonInit seasonModel seasonYearAndSettings viewedSeason setupMarkers setupShared'.replace(' setupShared', ''))],
    },
    backup: {
        spec: ['7. Data in and out'], guide: ['work', 'old-app'],
        src: [...c('Backup RestoreDialog TickedList'), ...u('backup backupFile restore appSession sessionSerializer oldBackup oldLocal'), ...x('useBackupFile'), ...d('backupCopy restored everything')],
        other: [...fast('backup'), ...shared('backupExpert restore restoreExtras'), ...rules('restoreWrites'), ...unit('backup backupFile restore restoreSettings unsent oldLocal auditFindings')],
    },
    undo: {
        spec: ['12.6 Undo is not global', 'Undoing a draft'], guide: ['work'],
        src: [...c('ResetDialog'), ...u('reset draftMoves'), ...h('useUndoableState useBoardUndo')],
        other: [...fast('reset undoPicks'), ...shared('resetLate'), ...unit('reset')],
    },
    settings: {
        spec: ['8. Positions'], guide: ['settings'],
        src: [...c('SettingsModal LineupMatrix'), ...u('appSettings prefs sharedSettings team positionTaxonomy'), ...d('settingsBinding sessionRecords')],
        other: [...fast('lineupMatrix columnOrder'), ...unit('lineup team settingsAndLinks seasonYearAndSettings')],
    },
    viewer: {
        spec: ['6. Multiple experts', '12.0 The backend is swappable'], guide: ['work', 'files'],
        src: [...d('viewerLayer adoptWork restored')],
        other: [...shared('onlyLooking viewerSeason'), ...unit('viewerBoards visitorOnShared expertVsViewer noClientSeeding')],
    },
    phone: { spec: ['9. Everywhere'], guide: ['basics'], src: h('useIsMobile'), other: fast('phoneDraftHold touchDrag layout') },
    csv: { spec: ['12.0 The backend is swappable'], guide: ['files', 'csv'], src: d('csv/adapter csv/compile csv/duplicates csv/identity csv/list csv/visitor'), other: unit('csvAdapter csvCompile csvIdentity') },
};
