import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { useRecomp } from "@/lib/RecompContext";
import { useLoggingDate } from "@/lib/LoggingDateContext";
import FoodEntryComposer from "@/components/nutrition/FoodEntryComposer";
import AIScanComingSoon from "@/components/common/AIScanComingSoon";
import RecipeLibrary from "@/components/nutrition/RecipeLibrary";
import { createFoodDraft, validFoodDraft } from "@/lib/foodEntryDraft";
import { formatWeekdayName } from "@/lib/loggingDateUtils";
import LoggingDatePicker from "@/components/LoggingDatePicker";
import FuelSegmentedControl, { fuelPanelId, fuelTabId } from "@/components/nutrition/FuelSegmentedControl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import MacroBar from "@/components/common/MacroBar";
import MacroDonut from "@/components/common/MacroDonut";
import MealTemplatesCard from "@/components/nutrition/MealTemplatesCard";
import GroceryListCard from "@/components/nutrition/GroceryListCard";
import AddRecipeCard from "@/components/nutrition/AddRecipeCard";
import CustomTargetsCard from "@/components/nutrition/CustomTargetsCard";
import FoodDiaryCard from "@/components/nutrition/FoodDiaryCard";
import FoodSearchCard from "@/components/nutrition/FoodSearchCard";
import NutritionSignalCard from "@/components/nutrition/NutritionSignalCard";
import QualityScoreBadge from "@/components/nutrition/QualityScoreBadge";
import PremiumBadge from "@/components/premium/PremiumBadge";
import { Plus, ScanLine, Camera, ChartPie, ChevronDown, SlidersHorizontal, CalendarDays, ArrowRight, Pencil } from "lucide-react";
// Loaded on demand so the ~110KB @zxing barcode decoder (and the flag-gated AI
// food-photo scanner) stay out of the Fuel tab's initial chunk and only download
// when the user actually opens a scanner.
const BarcodeScanner = lazy(() => import("@/components/nutrition/BarcodeScanner"));
const FoodPhotoScan = lazy(() => import("@/components/nutrition/FoodPhotoScan"));
import PullToRefresh from "@/components/common/PullToRefresh";
import { featureFlags } from "@/lib/featureFlags";
import { usePremiumAccess } from "@/lib/PremiumAccessContext";
import { PREMIUM_FEATURES } from "../../base44/shared/premiumDomain";
import { useToast } from "@/components/ui/use-toast";
import { LOGGABLE_MEALS, copiedEntries, defaultMealForTime, recentLoggedFoods } from "@/lib/foodLogging";

const empty = { name: "", serving_description: "", serving_grams: "", calories: "", protein_g: "", carbs_g: "", fat_g: "", fiber_g: "" };
const num = (v) => (v === "" ? null : Number(v));

export default function Nutrition() {
  const {
    strategy, logs, foods, foodLogEntries, addFood, logFoodEntry, deleteFoodLogEntry, upsertDailyLog, reload, ensureDateLoaded
  } = useRecomp();
  const { toast } = useToast();
  // Every add path (scan, search, recent, templates, manual) logs into this
  // meal. Defaults to the meal for the current time of day.
  const [meal, setMeal] = useState(() => defaultMealForTime());
  // Keys of quick adds in flight, so a double tap logs a food once.
  const quickAddsRef = useRef(new Set());
  const [quickAdding, setQuickAdding] = useState(() => new Set());
  const { selectedDate, isToday } = useLoggingDate();
  const { canAccess, releaseFlags } = usePremiumAccess();
  // The server is the authority (analyzeFoodPhoto and uploadAnalysisPhoto
  // return 403 without ENABLE_FOOD_PHOTO_SCAN or the entitlement); this only
  // hides an entry point the backend would refuse. The release flag comes from
  // that same Secret via getPremiumAccess, and is checked before the
  // entitlement: Premium alone must not open a data flow the deployment has
  // not accepted.
  const canUsePhotoScan = releaseFlags.foodPhotoScan && canAccess(PREMIUM_FEATURES.FOOD_PHOTO);
  const [form, setForm] = useState(empty);
  const [scanOperation, setScanOperation] = useState(null);
  const scanOperationRef = useRef(null);
  const [review, setReview] = useState(null);
  const closeScanner = useCallback(() => setScanOperation(null), []);
  const librarySavingRef = useRef(false);
  const [librarySaving, setLibrarySaving] = useState(false);
  const openScanner = (source, target = { date: selectedDate, meal }, returnFocusElement) => {
    const focusTarget = returnFocusElement ?? target.returnFocusElement ?? (typeof document === "undefined" ? null : document.activeElement);
    setReview(null);
    setScanOperation({ ...target, returnFocusElement: focusTarget, source });
  };
  const openReview = (food, source, foodId, target = { date: selectedDate, meal }) => {
    const returnFocusElement = target.returnFocusElement ?? (typeof document === "undefined" ? null : document.activeElement);
    setScanOperation(null);
    setReview({ ...target, returnFocusElement, foods: food ? [createFoodDraft(food, source, foodId)] : [] });
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, pathname } = useLocation();
  const isActive = pathname === "/nutrition";
  scanOperationRef.current = isActive ? scanOperation : null;
  useEffect(() => {
    if (isActive) return;
    setReview(null);
    setScanOperation(null);
  }, [isActive]);
  const detailsRef = useRef(null);
  const foodFormId = useId();
  const requestedPanel = searchParams.get("panel");
  const requestedSegment = searchParams.get("segment");
  const [targetsExpanded, setTargetsExpanded] = useState(
    () => requestedPanel === "targets"
  );
  const [segment, setSegment] = useState(() => {
    if (requestedPanel === "targets") return "tools";
    const urlSeg = searchParams.get("segment");
    return urlSeg === "library" || urlSeg === "tools" ? urlSeg : "diary";
  });
  const [showAllFoods, setShowAllFoods] = useState(false);
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const manualFormRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const selectedLog = useMemo(
    () => logs.find((l) => l.date === selectedDate) ?? null,
    [logs, selectedDate]
  );

  const weekday = formatWeekdayName(selectedDate);

  const handleSegmentChange = useCallback((newSeg) => {
    setReview(null);
    setScanOperation(null);
    setSegment(newSeg);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("panel");
        if (newSeg === "diary") {
          next.delete("segment");
        } else {
          next.set("segment", newSeg);
        }
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const logToToday = async (food, source, sourceFoodId) => {
    if (featureFlags.itemizedFoodDiary) {
      return logFoodEntry({
        date: selectedDate, meal, name: food.name,
        serving_description: food.serving_description || "1 serving", quantity: 1,
        calories: food.calories ?? 0, protein_g: food.protein_g ?? 0,
        carbs_g: food.carbs_g ?? 0, fat_g: food.fat_g ?? 0, fiber_g: food.fiber_g ?? 0,
        source, source_food_id: sourceFoodId
      });
    }
    await upsertDailyLog(selectedDate, null, {
      increments: {
        calories: food.calories ?? 0,
        protein_g: food.protein_g ?? 0,
        carbs_g: food.carbs_g ?? 0,
        fat_g: food.fat_g ?? 0
      }
    });
  };

  useEffect(() => {
    if (!strategy || pathname !== "/nutrition" || requestedPanel !== "targets" || segment !== "tools") return undefined;
    const timer = window.setTimeout(() => {
      detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [requestedPanel, strategy, pathname, segment]);

  // Cached tab roots also receive fresh URL parameters when opened from More.
  useEffect(() => {
    if (pathname !== "/nutrition") return;
    if (requestedPanel === "targets") {
      setSegment("tools");
      setTargetsExpanded(true);
    } else setSegment(requestedSegment === "library" || requestedSegment === "tools" ? requestedSegment : "diary");
  }, [requestedPanel, requestedSegment, pathname]);

  useEffect(() => {
    if (!state?.scrollTo || !strategy?.id || pathname !== "/nutrition") return;
    let scrollFrame;
    const frame = requestAnimationFrame(() => {
      scrollFrame = requestAnimationFrame(() => {
        const el = document.getElementById(state.scrollTo);
        if (el) el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(scrollFrame); };
  }, [state?.scrollTo, segment, strategy?.id, pathname]);

  // Fetch on-demand data for historical dates outside the current-week batch.
  useEffect(() => {
    ensureDateLoaded?.(selectedDate);
  }, [ensureDateLoaded, selectedDate]);

  const handleScannedFood = async (food, reviewFood) => {
    if (!scanOperation) return;
    if (reviewFood && scanOperation.source === "photo" && Array.isArray(food.items)) {
      setReview({ ...scanOperation, foods: food.items.map((item) => ({ ...createFoodDraft(item, "photo"), review_note: item.notes || "Check the estimated portion and nutrition." })) });
    } else if (reviewFood) openReview(food, scanOperation.source, undefined, scanOperation);
    else {
      if (!validFoodDraft(createFoodDraft(food))) throw new Error("Nutrition is incomplete. Review the food and fill in missing values before logging.");
      await addFood(food);
      // A stale completion must not put a toast over the next scanner's Close
      // control or steal its focus when that notification is dismissed.
      if (scanOperationRef.current === scanOperation) {
        toast({ title: "Food saved to library", returnFocusElement: scanOperation.returnFocusElement });
      }
    }
    // A library save can finish after navigation and a new scanner launch.
    // Only dismiss the scanner that initiated this result.
    setScanOperation((current) => current === scanOperation ? null : current);
  };

  // Reuses a FoodItem saved on an earlier tap (savedFoodId) so a retry after a
  // failed diary write, or "Today" after "Library", never duplicates it.
  /** @param {{ savedFoodId?: string, onSaved?: (id: string) => void }} [options] */
  const handleSearchAdd = async (food, addToToday, options = {}) => {
    if (addToToday) {
      openReview(food, "search", options.savedFoodId);
      return;
    }
    if (!validFoodDraft(createFoodDraft(food))) throw new Error("Review the missing nutrition before saving.");
    let foodId = options.savedFoodId;
    if (!foodId) {
      foodId = (await addFood(food)).id;
      options.onSaved?.(foodId);
    }
  };

  const mealLabel = LOGGABLE_MEALS.find((option) => option.value === meal)?.label ?? "Other";

  // One-tap adds: logged once per tap, confirmed with an Undo, and a failure
  // says so instead of failing silently.
  const quickAdd = async (key, name, add, returnFocusElement) => {
    if (quickAddsRef.current.has(key)) return;
    quickAddsRef.current.add(key);
    setQuickAdding(new Set(quickAddsRef.current));
    try {
      const created = await add();
      let addedToast;
      addedToast = toast({
        title: `${name} added to ${mealLabel}`,
        returnFocusElement,
        action: created?.id && featureFlags.itemizedFoodDiary ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={async () => {
              try {
                await deleteFoodLogEntry(created.id);
                addedToast?.dismiss();
              } catch {
                toast({ title: `Couldn't undo ${name}`, variant: "destructive" });
              }
            }}
          >
            Undo
          </Button>
        ) : undefined
      });
    } catch (error) {
      toast({ title: `Couldn't add ${name}`, description: error.reconciliationRequired ? "Review or discard the incomplete food entries for this day first." : undefined, variant: "destructive" });
    } finally {
      quickAddsRef.current.delete(key);
      setQuickAdding(new Set(quickAddsRef.current));
    }
  };

  const quickAddFood = (f, returnFocusElement) => quickAdd(`food:${f.id}`, f.name, () => logToToday(f, "library", f.id), returnFocusElement);

  // Recent foods are what the user actually logged (with the quantity they
  // logged), not the newest library items.
  const recentFoods = useMemo(() => recentLoggedFoods(foodLogEntries), [foodLogEntries]);
  const quickAddRecent = (entry, returnFocusElement) => quickAdd(
    `recent:${entry.id}`,
    entry.name,
    () => logFoodEntry(copiedEntries([entry], selectedDate, meal)[0]),
    returnFocusElement
  );

  const handleNudge = useCallback((action) => {
    if (!action) return;
    if (action.type === "add_food" && action.food) {
      quickAddFood(action.food);
    } else if (action.type === "open_form") {
      setManualFormOpen(true);
      requestAnimationFrame(() => {
        manualFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }, [quickAddFood]);

  if (!strategy) return (
    <div className="space-y-5">
      <div className="h-8 w-40 animate-pulse rounded-xl bg-panel2" />
      <div className="h-36 animate-pulse rounded-xl bg-panel2" />
      <div className="h-72 animate-pulse rounded-xl bg-panel2" />
      <div className="h-48 animate-pulse rounded-xl bg-panel2" />
    </div>
  );

  const consumed = {
    calories: selectedLog?.calories ?? 0,
    protein: selectedLog?.protein_g ?? 0,
    carbs: selectedLog?.carbs_g ?? 0,
    fat: selectedLog?.fat_g ?? 0
  };

  const saveFood = async (addToToday) => {
    if (librarySavingRef.current) return;
    const food = {
      source: "manual",
      name: form.name,
      serving_description: form.serving_description || "1 serving",
      serving_grams: num(form.serving_grams),
      calories: num(form.calories),
      protein_g: num(form.protein_g),
      carbs_g: num(form.carbs_g),
      fat_g: num(form.fat_g),
      fiber_g: num(form.fiber_g)
    };
    if (addToToday) {
      openReview(food, "manual");
      return;
    }
    if (!validFoodDraft(createFoodDraft(food))) {
      toast({ title: "Fill in calories, protein, carbs, and fat before saving", variant: "destructive" });
      return;
    }
    librarySavingRef.current = true;
    setLibrarySaving(true);
    try {
      await addFood(food);
      setForm(empty);
      toast({ title: "Food saved to library" });
    } catch {
      toast({ title: "Couldn't save food. Your entries are still here.", variant: "destructive" });
    } finally {
      librarySavingRef.current = false;
      setLibrarySaving(false);
    }
  };

  const canSave = form.name && form.calories;

  return (
    <PullToRefresh onRefresh={reload}>
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Nutrition</h1>

      <LoggingDatePicker weekStrip />

      {/* Macro bars — persistent above segments */}
      <Card className="bg-panel border-line">
        <CardContent className="p-5 space-y-3">
          <MacroBar label="Calories" value={consumed.calories} target={strategy.calorie_target} colorClass="bg-teal" />
          <MacroBar label="Protein" value={consumed.protein} target={strategy.protein_target_g} unit="g" colorClass="bg-teal" />
          <MacroBar label="Carbs" value={consumed.carbs} target={strategy.carb_target_g} unit="g" colorClass="bg-blue" />
          <MacroBar label="Fat" value={consumed.fat} target={strategy.fat_target_g} unit="g" colorClass="bg-gold" />
        </CardContent>
      </Card>

      <FuelSegmentedControl value={segment} onChange={handleSegmentChange} />
      <div className="flex flex-wrap justify-between gap-2 text-xs text-teal">
        <Link className="inline-flex min-h-11 items-center" to={`/progress?section=nutrition&date=${selectedDate}`}>Nutrition report</Link>
        <Link className="inline-flex min-h-11 items-center" to={`/more/coach?date=${selectedDate}&topic=protein`}>Ask Coach about protein</Link>
      </div>

      {/* ── Diary ── */}
      {segment === "diary" && (
        <div
          id={fuelPanelId("diary")}
          role="tabpanel"
          aria-labelledby={fuelTabId("diary")}
          className="space-y-5"
        >
          {featureFlags.itemizedFoodDiary && <FoodDiaryCard date={selectedDate} onAdd={(targetMeal) => openReview(null, "manual", undefined, { date: selectedDate, meal: targetMeal })} />}

          <div role="radiogroup" aria-label="Add foods to" className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground" aria-hidden="true">Add foods to</p>
            <div className="grid grid-cols-4 gap-1.5">
              {LOGGABLE_MEALS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={meal === option.value}
                  onClick={() => setMeal(option.value)}
                  className={`min-h-11 rounded-lg border text-xs font-medium transition-colors ${
                    meal === option.value ? "border-teal bg-teal/15 text-teal" : "border-line bg-panel2 text-muted-foreground"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <NutritionSignalCard onNudge={handleNudge} />

          {/* Scan — fastest add path */}
          <Card className="bg-panel border-line">
            <CardContent className="p-5 space-y-3">
              <h2 className="font-medium">Scan food</h2>
              <div className="grid grid-cols-2 gap-3">
                {/* Barcode comes first so it never shifts when Snap food appears
                    after premium access loads (a mid-shift tap would open the
                    photo scanner instead). */}
                <Button variant="outline" className="min-h-11" onClick={(event) => openScanner("barcode", undefined, event.currentTarget)}>
                  <ScanLine className="w-4 h-4 mr-1" /> Barcode
                </Button>
                {canUsePhotoScan && (
                  <Button variant="outline" className="min-h-11" onClick={(event) => openScanner("photo", undefined, event.currentTarget)}>
                    <Camera className="w-4 h-4 mr-1" /> Snap food
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Search foods online — build the library from branded nutrition */}
          <FoodSearchCard onAdd={handleSearchAdd} addLabel={isToday ? "Review for today" : `Review for ${weekday}`} />

          {/* Recent foods — what the user logged lately, one tap to log again */}
          {featureFlags.itemizedFoodDiary ? recentFoods.length > 0 && (
            <Card className="bg-panel border-line">
              <CardContent className="p-5 space-y-3">
                <h2 className="font-medium">Recent foods</h2>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-5 px-5" style={{ scrollbarWidth: "none" }}>
                  {recentFoods.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={(event) => quickAddRecent(entry, event.currentTarget)}
                      disabled={quickAdding.has(`recent:${entry.id}`)}
                      aria-label={`Add ${entry.name} to ${mealLabel}`}
                      className="flex-none rounded-xl border border-line bg-panel2 px-3 py-2 text-left min-w-[110px] max-w-[150px] active:opacity-70 transition-opacity disabled:opacity-50"
                    >
                      <div className="text-sm font-medium truncate">{entry.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {Number(entry.quantity) !== 1 ? `${entry.quantity} × ` : ""}{entry.serving_description}
                      </div>
                      <div className="text-xs text-muted-foreground">{entry.calories} kcal · {entry.protein_g}p</div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : foods.length > 0 && (
            <Card className="bg-panel border-line">
              <CardContent className="p-5 space-y-3">
                <h2 className="font-medium">Recent foods</h2>
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-5 px-5" style={{ scrollbarWidth: "none" }}>
                  {foods.slice(0, 8).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={(event) => quickAddFood(f, event.currentTarget)}
                      disabled={quickAdding.has(`food:${f.id}`)}
                      className="flex-none rounded-xl border border-line bg-panel2 px-3 py-2 text-left min-w-[110px] max-w-[150px] active:opacity-70 transition-opacity disabled:opacity-50"
                    >
                      <div className="text-sm font-medium truncate">{f.name}</div>
                      <div className="text-xs text-muted-foreground">{f.calories} kcal · {f.protein_g}p</div>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Meal templates — one-tap multi-item add */}
          <MealTemplatesCard date={selectedDate} meal={meal} />

          {/* Compact meal-planner entry point. The full card lives in Tools; Diary
              is the logging surface, so this stays a single low-emphasis row. */}
          <Card className="border-line bg-panel">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-panel2 text-teal">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">Weekly meal plan</span>
                    <PremiumBadge />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Seven days of meals from your targets.
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="min-h-11 border-line">
                <Link to="/nutrition/meal-plan">
                  Open meal planner <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* Manual form — collapsed under "Add manually" so the intimidating path is opt-in */}
          <Card ref={manualFormRef} className="scroll-mt-4 bg-panel border-line">
            <CardContent className="px-5 py-1">
              <h2 className="pt-4 font-medium">Quick add food</h2>
              <details
                className="group"
                open={manualFormOpen}
                onToggle={(e) => setManualFormOpen(e.currentTarget.open)}
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between py-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-3 text-left">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-panel2 text-teal">
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-medium">Add manually</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        Enter a food by hand
                      </span>
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <fieldset disabled={librarySaving} className="min-w-0 pb-5 pt-2 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2 space-y-1.5">
                      <Label htmlFor={`${foodFormId}-name`}>Food name</Label>
                      <Input id={`${foodFormId}-name`} className="h-11" value={form.name} onChange={(e) => set("name", e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${foodFormId}-serving`}>Serving</Label>
                      <Input id={`${foodFormId}-serving`} className="h-11" value={form.serving_description} onChange={(e) => set("serving_description", e.target.value)} placeholder="1 cup" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${foodFormId}-grams`}>Grams</Label>
                      <Input id={`${foodFormId}-grams`} className="h-11" type="number" value={form.serving_grams} onChange={(e) => set("serving_grams", e.target.value)} />
                    </div>
                    <Field id={`${foodFormId}-calories`} label="Calories" accessibleLabel="Food calories" v={form.calories} on={(v) => set("calories", v)} />
                    <Field id={`${foodFormId}-protein`} label="Protein (g)" accessibleLabel="Food protein (g)" v={form.protein_g} on={(v) => set("protein_g", v)} />
                    <Field id={`${foodFormId}-carbs`} label="Carbs (g)" accessibleLabel="Food carbs (g)" v={form.carbs_g} on={(v) => set("carbs_g", v)} />
                    <Field id={`${foodFormId}-fat`} label="Fat (g)" accessibleLabel="Food fat (g)" v={form.fat_g} on={(v) => set("fat_g", v)} />
                    <Field id={`${foodFormId}-fiber`} label="Fiber (g)" accessibleLabel="Food fiber (g)" v={form.fiber_g} on={(v) => set("fiber_g", v)} />
                  </div>
                  <div className="grid grid-cols-1 gap-2 pt-1 min-[360px]:grid-cols-2">
                    <Button variant="outline" className="min-h-11 w-full" disabled={!canSave || librarySaving} onClick={() => saveFood(false)}>{librarySaving ? "Saving…" : "Save to library"}</Button>
                    <Button className="min-h-11 w-full bg-teal text-buttonText hover:opacity-90" disabled={!canSave || librarySaving} onClick={() => saveFood(true)}>
                      <Plus className="w-4 h-4 mr-1" /> Review food
                    </Button>
                  </div>
                </fieldset>
              </details>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Library ── */}
      {segment === "library" && (
        <div
          id={fuelPanelId("library")}
          role="tabpanel"
          aria-labelledby={fuelTabId("library")}
          className="space-y-5"
        >
          <FoodSearchCard onAdd={handleSearchAdd} addLabel={isToday ? "Review for today" : `Review for ${weekday}`} />

          <Card className="bg-panel border-line">
            <CardContent className="p-5 space-y-3">
              <h2 className="font-medium">Food library</h2>
              {foods.length === 0 && <p className="text-sm text-muted-foreground">No foods saved yet.</p>}
              {(showAllFoods ? foods : foods.slice(0, 12)).map((f) => (
                <div key={f.id} className="space-y-1.5 py-2 border-b border-lineSoft last:border-0">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{f.name}</div>
                      <div className="text-xs text-muted-foreground">{f.calories} kcal · {f.protein_g}p / {f.carbs_g}c / {f.fat_g}f</div>
                    </div>
                    <button
                      type="button"
                      onClick={(event) => quickAddFood(f, event.currentTarget)}
                      disabled={quickAdding.has(`food:${f.id}`)}
                      aria-label={`Add ${f.name} to ${mealLabel}`}
                      className="shrink-0 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-xs font-medium text-foreground active:opacity-70 transition-opacity disabled:opacity-50"
                    >
                      <Plus className="inline w-3 h-3 mr-0.5" />Add
                    </button>
                  </div>
                  <QualityScoreBadge food={f} />
                </div>
              ))}
              {foods.length > 12 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full border-line min-h-11"
                  onClick={() => setShowAllFoods((v) => !v)}
                >
                  {showAllFoods ? "Show less" : `Show all ${foods.length} items`}
                </Button>
              )}
            </CardContent>
          </Card>

          <div id="meal-templates-section">
            <MealTemplatesCard date={selectedDate} meal={meal} />
          </div>
          <RecipeLibrary date={selectedDate} meal={meal} />
        </div>
      )}

      {/* ── Tools ── */}
      {segment === "tools" && (
        <div
          id={fuelPanelId("tools")}
          role="tabpanel"
          aria-labelledby={fuelTabId("tools")}
          className="space-y-5"
        >
          {/* Scan card */}
          <Card className="bg-panel border-line">
            <CardContent className="p-5 space-y-3">
              <h2 className="font-medium">Scan food</h2>
              <p className="text-sm text-muted-foreground">Look up food, review its portions, then log it.</p>
              <div className="grid grid-cols-2 gap-3">
                {/* Barcode comes first so it never shifts when Snap food appears
                    after premium access loads (a mid-shift tap would open the
                    photo scanner instead). */}
                <Button variant="outline" className="min-h-11" onClick={(event) => openScanner("barcode", undefined, event.currentTarget)}>
                  <ScanLine className="w-4 h-4 mr-1" /> Barcode
                </Button>
                {canUsePhotoScan && (
                  <Button variant="outline" className="min-h-11" onClick={(event) => openScanner("photo", undefined, event.currentTarget)}>
                    <Camera className="w-4 h-4 mr-1" /> Snap food
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <AIScanComingSoon />

          {/* Macro breakdown + Custom targets */}
          <Card ref={detailsRef} className="scroll-mt-4 bg-panel border-line">
            <CardContent className="px-5 py-1">
              <details className="group border-b border-lineSoft">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between py-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-3 text-left">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-panel2 text-teal">
                      <ChartPie className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-medium">Macro breakdown</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        See {isToday ? "today's" : `${weekday}'s`} calorie split
                      </span>
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="pb-5 pt-2">
                  <MacroDonut protein={consumed.protein} carbs={consumed.carbs} fat={consumed.fat} />
                </div>
              </details>

              <details
                className="group"
                open={targetsExpanded}
                onToggle={(event) => setTargetsExpanded(event.currentTarget.open)}
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between py-3 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-3 text-left">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-panel2 text-teal">
                      <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-medium">Targets &amp; adaptive mode</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        Review or override your plan
                      </span>
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="pb-5 pt-2">
                  <CustomTargetsCard embedded />
                </div>
              </details>
            </CardContent>
          </Card>

          {/* Adaptive weekly meal plan */}
          <Card className="border-line bg-panel">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal/15 text-teal">
                  <CalendarDays className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium">Adaptive weekly meal plan</h2>
                    <PremiumBadge />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Turn your targets and last check-in into seven days of meals and one grocery list.
                  </p>
                </div>
              </div>
              <Button asChild variant="outline" className="w-full border-line">
                <Link to="/nutrition/meal-plan">
                  Open meal planner <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <div id="grocery-list-section">
            <GroceryListCard />
          </div>
          <AddRecipeCard />
        </div>
      )}

      {isActive && review && <FoodEntryComposer date={review.date} initialMeal={review.meal} initialFoods={review.foods} returnFocusElement={review.returnFocusElement} onClose={() => setReview(null)} onScan={openScanner} canPhotoScan={canUsePhotoScan} />}

      {isActive && scanOperation?.source === "barcode" && (
        <Suspense fallback={<ScannerLoading onClose={closeScanner} />}>
          <BarcodeScanner
            onClose={closeScanner}
            onResult={handleScannedFood}
            reviewLabel={`Review for ${scanOperation.date === selectedDate ? (isToday ? "today" : weekday) : formatWeekdayName(scanOperation.date)}`}
          />
        </Suspense>
      )}

      {isActive && releaseFlags.foodPhotoScan && scanOperation?.source === "photo" && (
        <Suspense fallback={<ScannerLoading onClose={closeScanner} />}>
          <FoodPhotoScan
            onClose={closeScanner}
            onResult={handleScannedFood}
            onManual={() => { openReview(null, "manual", undefined, scanOperation); setScanOperation(null); }}
            reviewLabel={`Review for ${formatWeekdayName(scanOperation.date)}`}
          />
        </Suspense>
      )}
    </div>
    </PullToRefresh>
  );
}

function ScannerLoading({ onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key === "Tab") { event.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [onClose]);
  // Visible feedback while the lazily-loaded scanner chunk downloads, so a slow
  // mobile network doesn't make the tap look like it did nothing.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loading scanner"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-panel px-6 py-5">
        <div className="w-8 h-8 border-4 border-panel2 border-t-teal rounded-full animate-spin" />
        <span role="status" className="text-sm text-muted-foreground">Loading scanner…</span>
        <Button ref={closeRef} variant="outline" className="min-h-11" onClick={onClose}>Cancel scanner</Button>
      </div>
    </div>, document.body
  );
}

function Field({ id, label, accessibleLabel, v, on }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-label={accessibleLabel} className="h-11" type="number" inputMode="decimal" value={v} onChange={(e) => on(e.target.value)} />
    </div>
  );
}
