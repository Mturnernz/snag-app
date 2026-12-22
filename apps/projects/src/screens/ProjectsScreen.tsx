import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  SectionList,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Text } from '@snag/app-core/components/Text';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useEdgeInsets } from '@snag/app-core/hooks/useEdgeInsets';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import Icon from '@snag/app-core/components/Icon';
import AddProjectSheet from '../components/AddProjectSheet';
import ExportFooter from '@snag/app-core/components/ExportFooter';
import ExportSheet, { type ExportScope } from '@snag/app-core/components/ExportSheet';
import HomePickerSheet from '@snag/app-core/components/HomePickerSheet';
import { Colors, Radius, Spacing, Typography, MIN_TOUCH_TARGET } from '@snag/app-core/constants/theme';
import { useFirstCapture } from '@snag/app-core/hooks/useFirstCapture';
import { useHousehold } from '@snag/app-core/hooks/useHousehold';
import { RouteContext, useDockClearance } from '@snag/app-core/navigation/Dock';
import { useToast } from '@snag/app-core/hooks/useToast';
import {
  createLocation, createProject, formatMoney, getExpectedTotal, getProjects, getProjectsQuoted, inclGst,
  projectSubtitle,
} from '@snag/app-core/lib/supabase';
import type { ProjectInput } from '@snag/supabase-queries';
import {
  budgetRemaining, describeFinishedCost, describeRemaining, exportDateStamp, hasCost, groupProjectsByStatus, placeTitle,
  projectExportTable, showsBudgetRemaining, type RemainingTone,
} from '@snag/supabase-queries';
import { writeExport, type ExportFormat } from '@snag/app-core/lib/exportFile';
import { showAlert } from '@snag/app-core/lib/alert';
import {
  Project, PROJECT_STATUS_LABELS, RootStackParamList,
} from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * The Projects tab — what we're *changing* about the place.
 *
 * The third noun. The list holds what is wrong with the house, the House tab
 * holds what is in it, and neither could hold a renovation: a body of work with
 * a budget, a span of rooms, a folder of quotes, and an answer to "what did the
 * bathroom actually cost".
 *
 * **Grouped by state, never by date.** Underway, then Planned, then Complete — the
 * order somebody actually cares about them in, and the reason there is no
 * filter rail on this screen. A household has three or four projects, not
 * forty; a filter over four rows is a control charging vertical rent to answer
 * a question the rows already answer.
 *
 * **Done dims and sinks, and does not leave.** The list tab's rule is that
 * finishing something makes the list shorter, because the reward for doing a
 * household job is the item going away. A renovation is the opposite: the
 * finished one is the record you open in four years, in front of a valuer or an
 * insurer. So it takes the same `opacity: 0.62` a parked repeat takes — there is
 * nothing to do about it — and stays exactly where it can be found.
 *
 * **Day one is genuinely empty, and that is allowed here.** The House tab
 * arrives furnished with ghosts because a catalogue can guess that a kitchen has
 * a rangehood. Nothing can guess your renovations, and a suggested project would
 * be a fabrication rather than a prompt — the ghost rule's own argument, one
 * noun further on. The empty state names the second use instead: the renovation
 * you have already done.
 *
 * **There is no compose bar on this tab, and there must never be one.** A
 * project is started deliberately, at a desk, like a thing. The compose bar is
 * capture, capture is snags, and the ten-second gesture would produce a project
 * with a name and nothing else at the one moment nobody is standing at a
 * workbench.
 */
export default function ProjectsScreen() {
  const clearance = useDockClearance();
  const navigation = useNavigation<Nav>();
  const insets = useEdgeInsets();
  const {
    household, properties, activeProperty, locations, reloadLocations,
  } = useHousehold();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<Project[]>([]);
  // Null until the quoted read answers, and again if it fails: "No quotes" is
  // a claim, and a read that has not come back cannot make it.
  const [quoted, setQuoted] = useState<Map<string, number> | null>(null);
  // Each card with a budget line needs its page's Expected total. Absent until
  // that read answers, and after one that failed: the line says — rather than
  // falling back to a figure the page would contradict.
  const [expected, setExpected] = useState<Map<string, number>>(() => new Map());
  // The project row each figure was read against, and the project last opened.
  // See `readExpected`.
  const readAgainst = useRef(new Map<string, string>());
  const opened = useRef<string | null>(null);
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async (force = false) => {
    if (!activeProperty) return;
    const run = ++generation.current;
    try {
      const next = await getProjects(activeProperty.id);
      setProjects(next);
      // Never fatal: a card without its quoted line is still a card.
      getProjectsQuoted(next.map((p) => p.id)).then(setQuoted, () => setQuoted(null));
      readExpected(next, run, force);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Couldn't load the projects");
    } finally {
      setLoading(false);
    }
  }, [activeProperty?.id]);

  /**
   * The Expected total behind each card's budget line, **one project at a
   * time**. It is the page's whole read (`project_page`) and the page's own
   * arithmetic, so it is the heaviest request in the app; firing one per card
   * at once is the fan-out *What a press costs* in CLAUDE.md is about. Only
   * cards that show the line ask, and finished jobs with money on them, whose
   * card says what they cost. A newer load abandons an older loop, and
   * what an older loop already read stays on screen until it is replaced
   * rather than flashing back to —.
   *
   * **A figure is read again only when it can have changed** (31 October
   * 2026). The list is read every time it comes into view, and it used to read
   * every page again with it: four pages on the live household, one after
   * another, on every return from a project. Each is half a second alone and
   * five to nine when two overlap on this database, so tapping in and out
   * stacked them past the 8s statement timeout and the tab stopped loading.
   * Now a figure is kept while its project's row (every total on it, and when
   * it was changed) is what it was read against, and read again when that row
   * moves, when it is the project just opened (most edits happen there and not
   * all of them move a total on the row), after a read that failed, or on a
   * pull to refresh.
   */
  async function readExpected(list: Project[], run: number, force: boolean) {
    for (const p of list.filter((x) => showsBudgetRemaining(x) || (x.status === 'done' && hasCost(x)))) {
      if (run !== generation.current) return;
      const row = JSON.stringify(p);
      if (!force && p.id !== opened.current && readAgainst.current.get(p.id) === row) continue;
      try {
        // eslint-disable-next-line no-await-in-loop
        const total = await getExpectedTotal(p.id);
        if (run !== generation.current) return;
        readAgainst.current.set(p.id, row);
        if (opened.current === p.id) opened.current = null;
        setExpected((m) => new Map(m).set(p.id, total));
      } catch {
        if (run !== generation.current) return;
        readAgainst.current.delete(p.id);
        setExpected((m) => {
          const next = new Map(m);
          next.delete(p.id);
          return next;
        });
      }
    }
  }

  /** Opens a project, and marks its figure to be read again on the way back. */
  function openProject(projectId: string) {
    opened.current = projectId;
    navigation.navigate('ProjectDetail', { projectId });
  }

  // The dock's + on the You tab, and the last screen of setup.
  const newProject = (useContext(RouteContext) as { params?: { newProject?: number } } | undefined)?.params?.newProject;
  useEffect(() => {
    if (newProject) setSheetOpen(true);
  }, [newProject]);
  const firstCapture = useFirstCapture();
  useEffect(() => {
    if (activeProperty && firstCapture.takeAction(['startProject'])) setSheetOpen(true);
  }, [activeProperty?.id, firstCapture]);

  useFocusEffect(
    useCallback(() => {
      load();
      // Leaving the list ends its reads. They went on behind the project just
      // opened, competing with that page's own read for the same database.
      return () => {
        generation.current += 1;
      };
    }, [load])
  );

  const sections = useMemo(
    () =>
      groupProjectsByStatus(projects).map((group) => ({
        title: PROJECT_STATUS_LABELS[group.status],
        status: group.status,
        data: group.projects,
      })),
    [projects]
  );

  /**
   * A room added here is a room everywhere.
   *
   * Same RPC, same property and the same `reloadLocations()` the House tab's
   * *Add a room* line calls — rooms are a property's vocabulary, not one
   * screen's, and two screens keeping separate ideas of what rooms exist is how
   * the tabs stop describing the same house.
   */
  async function addRoom(name: string): Promise<boolean> {
    if (!activeProperty) return false;
    try {
      await createLocation(activeProperty.id, name);
      await reloadLocations();
      showToast(`${name} added`);
      return true;
    } catch (err: unknown) {
      // The RPC refuses a blank name and a duplicate in words, so this is worth
      // showing rather than swallowing.
      showAlert("Couldn't add that room", err instanceof Error ? err.message : 'Please try again.');
      return false;
    }
  }

  async function start(input: ProjectInput) {
    try {
      const project = await createProject(input);
      setSheetOpen(false);
      showToast('Started');
      await load();
      openProject(project.id);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Couldn't start that");
    }
  }

  /**
   * What has been done to this house, in one file.
   *
   * There is no lens on this tab, so both scopes are the same set of rows —
   * they are offered anyway because the sheet is one dialog everywhere and a
   * missing chip would read as a bug rather than as a simplification.
   *
   * **No brief.** `canBrief` is off: a brief asks what is wrong with something
   * and what it would take to fix, and nothing is wrong with a renovation that
   * has merely been recorded. The same reason the house record has no brief.
   */
  async function handleExport(scope: ExportScope, format: ExportFormat) {
    setExporting(true);
    try {
      const table = projectExportTable(projects, {
        household: household.name,
        place: activeProperty?.name ?? household.name,
        scope: scope === 'all' ? 'Everything' : "What's on screen",
        stamp: exportDateStamp(),
      });
      const { fileName, path } = await writeExport(table, format, []);
      setShowExport(false);
      showToast(path ? `Saved to ${fileName}` : `${fileName} downloaded`);
    } catch (err: unknown) {
      showAlert("Couldn't make that file", err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setExporting(false);
    }
  }

  // The headings below already count the jobs by state, so the line under the
  // title names only the home, and only when there is more than one.
  const placeName = placeTitle(activeProperty, properties);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => properties.length > 1 && setPlacesOpen(true)}
            disabled={properties.length < 2}
            style={styles.place}
            accessibilityRole={properties.length > 1 ? 'button' : undefined}
          >
            <Text style={styles.title} accessibilityRole="header">Projects</Text>
            {properties.length > 1 ? (
              <Icon name="chevron-down" size="sm" color={Colors.textMuted} />
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => setSheetOpen(true)}
            style={styles.newTap}
            accessibilityRole="button"
            accessibilityLabel="Start a project"
          >
            <View style={styles.newDisc}>
              <Icon name="add" size={20} color={Colors.primary} />
            </View>
          </Pressable>
        </View>
        {properties.length > 1 ? <Text style={styles.sub}>{placeName}</Text> : null}
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={Colors.primary} />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(clearance, Spacing.xxxl) + Spacing.lg },
            sections.length === 0 && styles.listEmpty,
          ]}
          stickySectionHeadersEnabled={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load(true);
                setRefreshing(false);
              }}
              tintColor={Colors.primary}
            />
          }
          renderSectionHeader={({ section }) => (
            <Text style={styles.group} accessibilityRole="header">{section.title}</Text>
          )}
          renderItem={({ item, section }) => (
            <ProjectCard
              project={item}
              quoted={quoted ? quoted.get(item.id) ?? null : undefined}
              expected={expected.get(item.id)}
              dim={section.status === 'done'}
              onPress={() => openProject(item.id)}
            />
          )}
          ListFooterComponent={
            projects.length > 0 ? (
              <ExportFooter label="Export what’s been done" onPress={() => setShowExport(true)} />
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Icon name="construct-outline" size="xxl" color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>Nothing on the go</Text>
              <Text style={styles.emptyBody}>
                A project is work you’re doing <Text style={styles.italic}>to</Text> the house — a
                renovation, a rebuild, a new heat pump. Planned or already finished, both belong
                here.
              </Text>
              <Pressable
                onPress={() => setSheetOpen(true)}
                style={styles.emptyCta}
                accessibilityRole="button"
                accessibilityLabel="Start a project"
              >
                <Text style={styles.emptyCtaLabel}>Start a project</Text>
              </Pressable>
              <Text style={styles.emptyFoot}>
                Recording one you’ve already finished is worth as much as planning one — it’s where
                the receipts and the guarantee live.
              </Text>
            </View>
          }
        />
      )}


      <ExportSheet
        visible={showExport}
        what="the projects"
        counts={{ view: projects.length, all: projects.length }}
        busy={exporting}
        onExport={handleExport}
        onCancel={() => setShowExport(false)}
      />

      <AddProjectSheet
        visible={sheetOpen}
        propertyId={activeProperty?.id ?? ''}
        locations={locations}
        onAddRoom={addRoom}
        onCancel={() => setSheetOpen(false)}
        onCreate={start}
      />

      <HomePickerSheet visible={placesOpen} onClose={() => setPlacesOpen(false)} />
    </View>
  );
}

/**
 * One project on the tab: what was budgeted, what the suppliers have quoted,
 * and what has actually been paid.
 *
 * **Three figures, stacked.** Label left, figure right, one line each: a
 * project's totals are the longest answers in the app, and three across a
 * phone is where `$182,103.71` gets cut in half. Each is the page's own figure
 * or the view's — Budgeted is the typed budget grossed to incl GST, Quoted is
 * the supplier rows' sum (`getProjectsQuoted`, never fatal), Paid is
 * `paid_total` — so nothing here is a second way of adding something up. A
 * figure nobody has is said in words, never as `$0`. **A figure never
 * shrinks**; the label beside it gives way instead, because half a number is
 * worse than a clipped noun.
 *
 * **Once money has gone out, the card says where the budget is heading.** A
 * fourth row, *Expected total*, is the page's own figure — paid, owed, agreed,
 * earmarked and still to decide — and under a bar comes *Budget remaining* or
 * *Over budget*: budget less that total, not budget less paid. Two payments
 * earmarked for the builder are money the budget still has to cover, and a
 * card reading "$68,101 left" over a job its own page calls $54,230 over is
 * the card the household stops believing. The line takes fern above 15% left,
 * brass down to 5%, clay at 5% or less and over, and says the percentage and
 * what is not billed yet underneath, so colour is never the only way to read
 * it. See `budgetRemaining`.
 *
 * **The bar is paid, then the rest of what is expected, against the budget.**
 * Paid is solid; the rest is the same hue, lighter, because it has not gone
 * out yet. When the total runs past the budget the bar is drawn to the total
 * and a notch marks where the budget ends, so the overrun is the part of the
 * bar past the notch.
 *
 * Under it: how many things are left to decide and what is owed — counts and
 * sums, nothing to believe.
 *
 * **A complete project says what it cost, and only that** (by the owner's
 * decision): its name, when it finished, and one line — *Cost $58,868 ·
 * $1,132 under budget* — dimmed. No figures to add up and no bar: a finished
 * job is opened to answer "what did it cost", and the budget it no longer has
 * to fit inside is a comparison, not a figure still moving. See
 * `describeFinishedCost`.
 */
const TONE: Record<RemainingTone, string> = {
  good: Colors.primary,
  warn: Colors.status.doing,
  danger: Colors.danger,
};

function ProjectCard({
  project,
  quoted,
  expected,
  dim,
  onPress,
}: {
  project: Project;
  /** Undefined while the quoted read is out or has failed; null when nobody has quoted. */
  quoted: number | null | undefined;
  /** The page's Expected total; undefined until it has been read, or when it could not be. */
  expected: number | undefined;
  dim: boolean;
  onPress: () => void;
}) {
  const money = (n: number) => formatMoney(n) ?? '';
  const budget = inclGst(project.budget, project.budgetInclGst);
  const paid = project.paidTotal;
  const shows = showsBudgetRemaining(project);
  const left = shows && expected !== undefined ? budgetRemaining(project, expected) : null;
  const remaining = left ? describeRemaining(left, money) : null;
  const toDecide = Math.max(project.itemCount - project.pricedCount, 0);
  const facts = [
    toDecide > 0 ? `${toDecide} to decide` : null,
    project.dueToPay > 0.005 ? `${formatMoney(project.dueToPay)} to pay` : null,
    project.openSnagCount > 0 ? `${project.openSnagCount} to sort out` : null,
  ].filter(Boolean);

  const figures: { label: string; value: string | null; blank: string }[] = [
    { label: 'Budgeted', value: budget !== null && budget > 0 ? formatMoney(budget) : null, blank: 'Not set' },
    {
      label: 'Quoted',
      value: quoted !== undefined && quoted !== null ? formatMoney(quoted) : null,
      blank: quoted === undefined ? '—' : 'No quotes',
    },
    { label: 'Paid', value: paid !== null && paid > 0.005 ? formatMoney(paid) : null, blank: 'Nothing yet' },
  ];
  if (shows) {
    figures.push({ label: 'Expected total', value: expected !== undefined ? money(expected) : null, blank: '—' });
  }

  return (
    <Pressable
      onPress={onPress}
      style={[styles.card, dim && styles.cardDone]}
      accessibilityRole="button"
      accessibilityLabel={project.name}
    >
      <View style={styles.cardTop}>
        <View style={styles.cardTitles}>
          <Text style={styles.cardName}>{project.name}</Text>
          {dim ? <Text style={styles.cardSub} numberOfLines={1}>{projectSubtitle(project)}</Text> : null}
        </View>
        <Icon name="chevron-forward" size={16} color={Colors.chevron} />
      </View>
      {dim ? (
        <Text style={styles.costLine}>
          {hasCost(project) ? describeFinishedCost(expected, budget, money) : 'No costs recorded'}
        </Text>
      ) : (
        <View style={styles.figures}>
          {figures.map((f) => (
            <View key={f.label} style={styles.figureRow}>
              <Text style={styles.figureLabel}>{f.label}</Text>
              <Text style={[styles.figureValue, f.value === null && styles.figureBlank]} numberOfLines={1}>
                {f.value ?? f.blank}
              </Text>
            </View>
          ))}
        </View>
      )}
      {shows && !dim ? (
        <View style={styles.remaining}>
          <BudgetBar
            budget={budget ?? 0}
            paid={paid ?? 0}
            expected={expected}
            colour={left ? TONE[left.tone] : Colors.chevron}
          />
          <View style={styles.figureRow}>
            <Text style={styles.remainingLabel}>{remaining?.label ?? 'Budget remaining'}</Text>
            <Text
              style={[styles.remainingValue, left ? { color: TONE[left.tone] } : styles.figureBlank]}
              numberOfLines={1}
            >
              {remaining?.value ?? '—'}
            </Text>
          </View>
          {remaining?.caption ? <Text style={styles.remainingCaption}>{remaining.caption}</Text> : null}
        </View>
      ) : null}
      {facts.length > 0 ? (
        <Text style={[styles.facts, project.overdueTotal > 0.005 && styles.factsOverdue]}>
          {facts.join('   ·   ')}
        </Text>
      ) : null}
    </Pressable>
  );
}

/**
 * Paid, then the rest of the expected total, measured against whichever is
 * larger of the budget and that total — with a notch where the budget ends
 * once the total has run past it. Until the total is known it is paid against
 * the budget and nothing else.
 */
function BudgetBar({
  budget, paid, expected, colour,
}: {
  budget: number;
  paid: number;
  expected: number | undefined;
  colour: string;
}) {
  const base = Math.max(budget, paid, expected ?? 0, 1);
  const pct = (n: number) => `${Math.min(Math.max(n / base, 0), 1) * 100}%` as const;
  const rest = expected !== undefined ? Math.max(expected - paid, 0) : 0;
  return (
    <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.barFill, { width: pct(paid), backgroundColor: colour }]} />
      <View style={[styles.barFill, styles.barRest, { width: pct(rest), backgroundColor: colour }]} />
      {base > budget + 0.005 ? <View style={[styles.barNotch, { left: pct(budget) }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: Spacing.lg + 4, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  place: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  title: {
    fontSize: Typography.largeTitle, lineHeight: 41, minHeight: 41, fontWeight: Typography.bold,
    color: Colors.textPrimary, letterSpacing: -0.4,
  },
  sub: { fontSize: Typography.subhead, color: Colors.textMuted, marginTop: 2 },
  newTap: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  newDisc: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primaryLight,
    alignItems: 'center', justifyContent: 'center',
  },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxxl * 2 },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  group: {
    fontSize: Typography.title3, lineHeight: 25, fontWeight: Typography.semibold,
    color: Colors.textPrimary, letterSpacing: -0.3,
    marginTop: Spacing.xl, marginBottom: Spacing.sm + 2, paddingHorizontal: 4,
  },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.card,
    paddingHorizontal: Spacing.lg + 2,
    paddingTop: Spacing.lg + 2,
    paddingBottom: Spacing.lg,
    marginBottom: Spacing.sm + 2,
    gap: Spacing.md,
  },
  // The same translucency a parked repeat takes on the list, for the same
  // reason: there is nothing to do about this one, and it stays findable.
  cardDone: { opacity: 0.62 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  cardTitles: { flex: 1, minWidth: 0, gap: 2 },
  cardName: { fontSize: Typography.body, lineHeight: 22, fontWeight: Typography.semibold, color: Colors.textPrimary },
  cardSub: { fontSize: Typography.subhead, color: Colors.textMuted },
  figures: { gap: Spacing.xs + 2 },
  costLine: { fontSize: Typography.body, color: Colors.textPrimary, fontVariant: ['tabular-nums'] },
  figureRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.md },
  figureLabel: { fontSize: Typography.subhead, color: Colors.textMuted, flexShrink: 1, minWidth: 0 },
  figureValue: {
    fontSize: Typography.body, color: Colors.textPrimary, fontVariant: ['tabular-nums'],
    flexShrink: 0, textAlign: 'right',
  },
  figureBlank: { fontSize: Typography.subhead, color: Colors.textMuted },
  remaining: { gap: Spacing.sm, marginTop: Spacing.xs },
  remainingLabel: {
    fontSize: Typography.subhead, fontWeight: Typography.semibold, color: Colors.textPrimary,
    flexShrink: 1, minWidth: 0,
  },
  remainingValue: {
    fontSize: Typography.body, fontWeight: Typography.semibold, fontVariant: ['tabular-nums'],
    flexShrink: 0, textAlign: 'right',
  },
  remainingCaption: { fontSize: Typography.subhead, color: Colors.textMuted, fontVariant: ['tabular-nums'], marginTop: -Spacing.xs },
  bar: { height: 6, borderRadius: 3, backgroundColor: Colors.track, overflow: 'hidden', flexDirection: 'row' },
  barFill: { height: 6 },
  // Not gone out yet: the same hue as paid, lighter. No new colour.
  barRest: { opacity: 0.35 },
  // Where the budget ends, cut into the bar in the card's own white.
  barNotch: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: Colors.surface },
  facts: { fontSize: Typography.subhead, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  factsOverdue: { color: Colors.danger },

  empty: { alignItems: 'center', paddingHorizontal: Spacing.xl },
  emptyTitle: {
    fontSize: Typography.lg,
    fontWeight: Typography.semibold,
    color: Colors.textPrimary,
    marginTop: Spacing.md,
  },
  emptyBody: {
    fontSize: Typography.sm,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  italic: { fontStyle: 'italic' },
  emptyCta: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  emptyCtaLabel: { color: Colors.white, fontSize: Typography.base, fontWeight: Typography.semibold },
  emptyFoot: {
    fontSize: Typography.xs,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: Spacing.md,
  },
});
