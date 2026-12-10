import { GoogleGenAI, Type } from '@google/genai';
import { addDays, getDayOfWeekIST, getTodayIST } from './time.ts';
import type { MessWorkspaceRecord } from './types.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

interface RotatingDishTemplate {
  dayOrder: number;
  lunch: string[];
  dinner: string[];
  nutritionTag: string;
  nonVegOption: string;
}

const WEEKLY_INDIAN_MESS_ROTATION: RotatingDishTemplate[] = [
  {
    dayOrder: 0, // Sunday
    lunch: ['Paneer Butter Masala', 'Jeera Rice', 'Dal Fry', 'Butter Roti', 'Boondi Raita', 'Gulab Jamun'],
    dinner: ['Mix Veg Kadhai', 'Tawa Roti', 'Yellow Moong Dal', 'Steamed Rice', 'Cucumber Salad'],
    nutritionTag: 'Sunday Special · Balanced Protein & Treat',
    nonVegOption: 'Homestyle Chicken Curry available at Non-Veg counter',
  },
  {
    dayOrder: 1, // Monday
    lunch: ['Rajma Masala', 'Steamed Basmati Rice', 'Aloo Gobhi Dry', 'Whole Wheat Roti', 'Onion Pickle'],
    dinner: ['Palak Paneer / Aloo Palak', 'Dal Tadka', 'Tawa Chapati', 'Jeera Rice', 'Buttermilk'],
    nutritionTag: 'Iron & Plant-Protein Rich',
    nonVegOption: 'Boiled Egg Curry option for Non-Veg members',
  },
  {
    dayOrder: 2, // Tuesday
    lunch: ['Chole Masala', 'Bhindi Do Pyaza', 'Steamed Rice', 'Roti', 'Mint Chaas'],
    dinner: ['Lauki Chana Dal', 'Soyabean Aloo Curry', 'Tawa Roti', 'Steamed Rice', 'Green Salad'],
    nutritionTag: 'High Fiber & Light Digestible',
    nonVegOption: 'Egg Bhurji counter option for Non-Veg members',
  },
  {
    dayOrder: 3, // Wednesday
    lunch: ['Kadhi Pakora', 'Aloo Jeera', 'Steamed Rice', 'Tawa Roti', 'Roasted Papad'],
    dinner: ['Matar Paneer', 'Masoor Dal Fry', 'Butter Chapati', 'Pulao Rice', 'Onion Salad'],
    nutritionTag: 'Midweek Probiotic & Dairy Protein',
    nonVegOption: 'Pepper Chicken Masala option for Non-Veg members',
  },
  {
    dayOrder: 4, // Thursday
    lunch: ['Sambar', 'Cabbage Poriyal', 'Tamarind / Steamed Rice', 'Chapati', 'Curd'],
    dinner: ['Dal Makhani (Light)', 'Mix Veg Bhaji', 'Tawa Roti', 'Jeera Rice', 'Sprouts Salad'],
    nutritionTag: 'South-North Balanced Amino Acids',
    nonVegOption: 'Anda Curry option for Non-Veg members',
  },
  {
    dayOrder: 5, // Friday
    lunch: ['Chana Masala', 'Baingan Bharta / Aloo Beans', 'Pulao Rice', 'Roti', 'Kachumber Salad'],
    dinner: ['Veg Kofta Curry', 'Arhar Dal Tadka', 'Tawa Roti', 'Steamed Rice', 'Curd'],
    nutritionTag: 'Complex Carbs & Micronutrients',
    nonVegOption: 'Chicken Biryani / Egg Curry counter option',
  },
  {
    dayOrder: 6, // Saturday
    lunch: ['Moong Dal Khichdi', 'Aloo Chokha / Besan Gatte', 'Curd', 'Roasted Papad', 'Pickle'],
    dinner: ['Kala Chana Curry', 'Tinda / Seasonal Sabzi', 'Tawa Roti', 'Steamed Rice', 'Kheer / Sweet'],
    nutritionTag: 'Weekend Recovery & Gut-Friendly',
    nonVegOption: 'Masala Omelette / Egg Curry option',
  },
];

function buildDeterministicSmartMenuPlan(
  db: MessWorkspaceRecord,
  params: { days: number; focusNote?: string }
) {
  const today = getTodayIST();
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const dietCounts = {
    VEG: activeMembers.filter((m) => m.dietaryPreference === 'VEG').length,
    NON_VEG: activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length,
    JAIN: activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length,
  };

  const recentMenus = Object.values(db.mealSchedules)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);
  const recentDishSet = new Set(
    recentMenus.flatMap((m) => [...m.lunch.items, ...m.dinner.items]).map((x) => x.toLowerCase())
  );

  const lowStockNames = db.inventory
    .filter((i) => i.quantity <= i.minThreshold)
    .map((i) => i.name.toLowerCase());

  const recentFeedback = db.feedback.slice(-20);
  const avgRating =
    recentFeedback.length > 0
      ? Number((recentFeedback.reduce((s, f) => s + f.rating, 0) / recentFeedback.length).toFixed(2))
      : null;

  const focus = (params.focusNote || '').toLowerCase();
  const totalDays = Math.min(7, Math.max(1, params.days));
  const targetDates = Array.from({ length: totalDays }, (_, idx) => addDays(today, idx));

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const plan = targetDates.map((dateStr, idx) => {
    const dayName = getDayOfWeekIST(dateStr);
    const dayIdx = Math.max(0, dayNames.indexOf(dayName));
    const template = WEEKLY_INDIAN_MESS_ROTATION[(dayIdx + (recentDishSet.size > 0 && idx === 0 ? 0 : 0)) % 7];

    let lunchItems = [...template.lunch];
    let dinnerItems = [...template.dinner];

    if (focus.includes('protein')) {
      if (!lunchItems.some((x) => x.toLowerCase().includes('sprout') || x.toLowerCase().includes('paneer'))) {
        lunchItems.push('Moong Sprouts Salad');
      }
      if (!dinnerItems.some((x) => x.toLowerCase().includes('soya') || x.toLowerCase().includes('paneer'))) {
        dinnerItems.push('Roasted Chana / Paneer Cubes');
      }
    } else if (focus.includes('light') || focus.includes('summer')) {
      lunchItems = lunchItems.filter((x) => !x.toLowerCase().includes('gulab'));
      if (!lunchItems.some((x) => x.toLowerCase().includes('chaas') || x.toLowerCase().includes('raita'))) {
        lunchItems.push('Jeera Chaas');
      }
    }

    // Avoid repeating exact main dishes seen yesterday if possible
    const yesterday = recentMenus[0];
    if (yesterday) {
      const yItems = new Set([...yesterday.lunch.items, ...yesterday.dinner.items].map((s) => s.toLowerCase()));
      if (lunchItems.some((item) => yItems.has(item.toLowerCase()))) {
        const alt = WEEKLY_INDIAN_MESS_ROTATION[(dayIdx + 2) % 7];
        lunchItems = [...alt.lunch];
      }
    }

    // Flag low-stock pantry substitution note
    const notes: string[] = [];
    if (dietCounts.JAIN > 0) {
      notes.push(`Prepare no-onion/no-garlic Jain portion for ${dietCounts.JAIN} Jain diner(s).`);
    } else {
      notes.push('Standard Satvik / Jain-adaptable tempering available on request.');
    }
    if (dietCounts.NON_VEG > 0) {
      notes.push(`${template.nonVegOption} (${dietCounts.NON_VEG} Non-Veg registered).`);
    }
    if (lowStockNames.some((n) => n.includes('paneer') || n.includes('milk'))) {
      notes.push('Pantry watch: dairy stock low — verify paneer/curd quantity before prep.');
    }

    return {
      date: dateStr,
      dayName,
      lunchItems,
      dinnerItems,
      jainAndVegNote: notes.join(' '),
      nutritionTag: template.nutritionTag,
    };
  });

  const balanceSummary = `Built-in Menu Engine generated ${plan.length} day(s) for ${activeMembers.length} active diner(s)${
    avgRating !== null ? ` (recent meal satisfaction avg: ${avgRating}★)` : ''
  }, avoiding consecutive curry repeats across ${recentMenus.length} recent schedule(s).`;

  const dietaryGuidance = `Active breakdown — Veg: ${dietCounts.VEG}, Non-Veg: ${dietCounts.NON_VEG}, Jain: ${dietCounts.JAIN}. Separate Jain tadka batch and protein-balanced dal/legume rotation included daily.`;

  return {
    engine: 'BUILTIN_ANALYTICS' as const,
    balanceSummary,
    dietaryGuidance,
    plan,
  };
}

export async function generateSmartMenuPlan(
  db: MessWorkspaceRecord,
  params: { days: number; focusNote?: string }
) {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicSmartMenuPlan(db, params);
  }

  const today = getTodayIST();
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const dietCounts = {
    VEG: activeMembers.filter((m) => m.dietaryPreference === 'VEG').length,
    NON_VEG: activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length,
    JAIN: activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length,
  };

  const recentMenus = Object.values(db.mealSchedules)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 14)
    .map((m) => ({
      date: m.date,
      lunch: m.lunch.items,
      dinner: m.dinner.items,
    }));

  const recentFeedback = db.feedback
    .slice(-20)
    .map((f) => ({ date: f.date, meal: f.mealType, rating: f.rating, comment: f.comment }));

  const targetDates = Array.from({ length: Math.min(7, Math.max(1, params.days)) }, (_, idx) =>
    addDays(today, idx)
  );

  const prompt = `You are a culinary nutrition and mess operations planner for "${db.messConfig.name}".
Target dates (IST): ${targetDates.join(', ')}.
Active diner dietary breakdown: ${JSON.stringify(dietCounts)} (total active members: ${activeMembers.length}).
Recent menus to avoid repeating too closely: ${JSON.stringify(recentMenus)}.
Recent diner feedback: ${JSON.stringify(recentFeedback)}.
Admin focus note: ${params.focusNote || 'Balanced wholesome Indian hostel/PG mess meals with good protein, seasonal vegetables, and variety.'}

Generate a balanced ${targetDates.length}-day menu plan with Lunch items, Dinner items, dietary notes (Veg / Non-Veg / Jain adaptation), and an overall nutritional balance check.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Return strictly valid JSON matching the schema. Ground recommendations in the provided member dietary counts, recent menus, and feedback.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            balanceSummary: { type: Type.STRING },
            dietaryGuidance: { type: Type.STRING },
            plan: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  date: { type: Type.STRING },
                  dayName: { type: Type.STRING },
                  lunchItems: { type: Type.ARRAY, items: { type: Type.STRING } },
                  dinnerItems: { type: Type.ARRAY, items: { type: Type.STRING } },
                  jainAndVegNote: { type: Type.STRING },
                  nutritionTag: { type: Type.STRING },
                },
                required: ['date', 'dayName', 'lunchItems', 'dinnerItems', 'jainAndVegNote', 'nutritionTag'],
              },
            },
          },
          required: ['balanceSummary', 'dietaryGuidance', 'plan'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return { engine: 'GEMINI' as const, ...parsed };
  } catch {
    return buildDeterministicSmartMenuPlan(db, params);
  }
}

function computeDeterministicDemandForecast(db: MessWorkspaceRecord, targetDate: string) {
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const approvedLeavesOnTarget = db.leaves.filter(
    (l) => l.status === 'APPROVED' && l.startDate <= targetDate && l.endDate >= targetDate
  );
  const leaveMemberIds = new Set(approvedLeavesOnTarget.map((l) => l.memberId));

  const eligibleLunch = activeMembers.filter(
    (m) => m.mealPlanType !== 'DINNER_ONLY' && !leaveMemberIds.has(m.id)
  );
  const eligibleDinner = activeMembers.filter(
    (m) => m.mealPlanType !== 'LUNCH_ONLY' && !leaveMemberIds.has(m.id)
  );

  const rsvpsOnDate = db.mealRsvps.filter((r) => r.date === targetDate);
  const lunchSkips = rsvpsOnDate.filter((r) => r.mealType === 'LUNCH' && r.choice === 'SKIP').length;
  const dinnerSkips = rsvpsOnDate.filter((r) => r.mealType === 'DINNER' && r.choice === 'SKIP').length;
  const lunchParcels = rsvpsOnDate.filter(
    (r) => r.mealType === 'LUNCH' && r.choice === 'EAT' && r.diningMode === 'TIFFIN_PARCEL'
  ).length;
  const dinnerParcels = rsvpsOnDate.filter(
    (r) => r.mealType === 'DINNER' && r.choice === 'EAT' && r.diningMode === 'TIFFIN_PARCEL'
  ).length;

  const extraGuestPlates = db.guestMealRequests
    .filter((g) => g.date === targetDate && g.status === 'APPROVED')
    .reduce(
      (acc, g) => {
        if (g.mealType === 'LUNCH') acc.lunch += g.guestCount;
        else acc.dinner += g.guestCount;
        return acc;
      },
      { lunch: 0, dinner: 0 }
    );

  const schedule = db.mealSchedules[targetDate];
  const targetDayOfWeek = getDayOfWeekIST(targetDate);

  const historyByDate: Record<
    string,
    { date: string; dayOfWeek: string; presentCount: number; lunchCount: number; dinnerCount: number }
  > = {};

  for (const att of db.attendance) {
    if (!historyByDate[att.date]) {
      historyByDate[att.date] = {
        date: att.date,
        dayOfWeek: getDayOfWeekIST(att.date),
        presentCount: 0,
        lunchCount: 0,
        dinnerCount: 0,
      };
    }
    if (att.status === 'PRESENT') historyByDate[att.date].presentCount++;
    if (att.lunchCheckIn) historyByDate[att.date].lunchCount++;
    if (att.dinnerCheckIn) historyByDate[att.date].dinnerCount++;
  }

  const allHistory = Object.values(historyByDate).sort((a, b) => b.date.localeCompare(a.date));
  const recentHistory = allHistory.slice(0, 21);
  const sameDayHistory = recentHistory.filter((h) => h.dayOfWeek === targetDayOfWeek);

  const lunchEligibleCount = Math.max(0, eligibleLunch.length - lunchSkips);
  const dinnerEligibleCount = Math.max(0, eligibleDinner.length - dinnerSkips);

  let lunchRatio = 1;
  let dinnerRatio = 1;
  const sampleDays = sameDayHistory.length >= 2 ? sameDayHistory : recentHistory;
  if (sampleDays.length > 0 && activeMembers.length > 0) {
    const avgLunch = sampleDays.reduce((s, d) => s + d.lunchCount, 0) / sampleDays.length;
    const avgDinner = sampleDays.reduce((s, d) => s + d.dinnerCount, 0) / sampleDays.length;
    const avgPresent = sampleDays.reduce((s, d) => s + d.presentCount, 0) / sampleDays.length;
    if (avgLunch > 0) {
      lunchRatio = Math.min(1, Math.max(0.65, avgLunch / Math.max(1, eligibleLunch.length)));
    } else if (avgPresent > 0) {
      lunchRatio = Math.min(1, Math.max(0.65, avgPresent / Math.max(1, activeMembers.length)));
    }
    if (avgDinner > 0) {
      dinnerRatio = Math.min(1, Math.max(0.65, avgDinner / Math.max(1, eligibleDinner.length)));
    } else if (avgPresent > 0) {
      dinnerRatio = Math.min(1, Math.max(0.65, avgPresent / Math.max(1, activeMembers.length)));
    }
  }

  const lunchStatus = schedule?.lunch.status ?? 'ON';
  const dinnerStatus = schedule?.dinner.status ?? 'ON';

  const estimatedLunchPlates =
    lunchStatus === 'OFF'
      ? 0
      : Math.max(0, Math.round(lunchEligibleCount * lunchRatio) + extraGuestPlates.lunch);

  const estimatedDinnerPlates =
    dinnerStatus === 'OFF'
      ? 0
      : Math.max(0, Math.round(dinnerEligibleCount * dinnerRatio) + extraGuestPlates.dinner);

  const confidenceLevel =
    recentHistory.length >= 7
      ? 'HIGH (7+ recorded days)'
      : recentHistory.length >= 2
        ? `MODERATE (${recentHistory.length} recorded days)`
        : 'BASELINE (Member roster + Leaves + RSVPs)';

  const vegCount = activeMembers.filter((m) => m.dietaryPreference === 'VEG').length;
  const nonVegCount = activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length;
  const jainCount = activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length;

  const prepRecommendations: string[] = [
    `Dietary batch split across ${activeMembers.length} active member(s): ${vegCount} Veg, ${nonVegCount} Non-Veg, ${jainCount} Jain.`,
  ];
  if (approvedLeavesOnTarget.length > 0 || lunchSkips > 0 || dinnerSkips > 0) {
    prepRecommendations.push(
      `Deductions applied: ${approvedLeavesOnTarget.length} approved leave(s), ${lunchSkips} Lunch skip(s), ${dinnerSkips} Dinner skip(s) to prevent overcooking.`
    );
  }
  if (lunchParcels > 0 || dinnerParcels > 0) {
    prepRecommendations.push(
      `Pack tiffin boxes separately before rush hour: ${lunchParcels} Lunch parcel(s), ${dinnerParcels} Dinner parcel(s).`
    );
  }
  if (extraGuestPlates.lunch > 0 || extraGuestPlates.dinner > 0) {
    prepRecommendations.push(
      `Included approved guest plates: +${extraGuestPlates.lunch} Lunch, +${extraGuestPlates.dinner} Dinner.`
    );
  }
  const lowStockCount = db.inventory.filter((i) => i.quantity <= i.minThreshold).length;
  if (lowStockCount > 0) {
    prepRecommendations.push(
      `Verify ${lowStockCount} low-stock pantry item(s) in Inventory before morning prep.`
    );
  }

  return {
    engine: 'BUILTIN_ANALYTICS' as const,
    targetDate,
    estimatedLunchPlates,
    estimatedDinnerPlates,
    confidenceLevel,
    rationale: `${targetDayOfWeek} (${targetDate}): ${activeMembers.length} active members minus ${approvedLeavesOnTarget.length} approved leave(s) and RSVPs (${lunchSkips} L-skip / ${dinnerSkips} D-skip), weighted by ${sampleDays.length} recorded attendance day(s). Lunch is ${lunchStatus}, Dinner is ${dinnerStatus}.`,
    prepRecommendations,
  };
}

export async function generateDemandForecast(db: MessWorkspaceRecord, targetDate: string) {
  const ai = getGeminiClient();
  if (!ai) {
    return computeDeterministicDemandForecast(db, targetDate);
  }

  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const approvedLeavesOnTarget = db.leaves.filter(
    (l) => l.status === 'APPROVED' && l.startDate <= targetDate && l.endDate >= targetDate
  ).length;

  const schedule = db.mealSchedules[targetDate];
  const targetDayOfWeek = getDayOfWeekIST(targetDate);

  const historyByDate: Record<
    string,
    { date: string; dayOfWeek: string; presentCount: number; lunchCount: number; dinnerCount: number }
  > = {};

  for (const att of db.attendance) {
    if (!historyByDate[att.date]) {
      historyByDate[att.date] = {
        date: att.date,
        dayOfWeek: getDayOfWeekIST(att.date),
        presentCount: 0,
        lunchCount: 0,
        dinnerCount: 0,
      };
    }
    if (att.status === 'PRESENT') historyByDate[att.date].presentCount++;
    if (att.lunchCheckIn) historyByDate[att.date].lunchCount++;
    if (att.dinnerCheckIn) historyByDate[att.date].dinnerCount++;
  }

  const recentHistory = Object.values(historyByDate)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 21);

  const prompt = `You are a kitchen demand & waste-reduction analyst for "${db.messConfig.name}".
Target Date: ${targetDate} (${targetDayOfWeek}).
Active Members: ${activeMembers.length}.
Approved Leaves Covering Target Date: ${approvedLeavesOnTarget}.
Scheduled Meal Status: Lunch=${schedule?.lunch.status ?? 'ON'}, Dinner=${schedule?.dinner.status ?? 'ON'}.
Dietary Counts: VEG=${activeMembers.filter((m) => m.dietaryPreference === 'VEG').length}, NON_VEG=${activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length}, JAIN=${activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length}.
Historical Attendance (last up to 21 recorded days): ${JSON.stringify(recentHistory)}.

Estimate realistic Lunch and Dinner plate counts (if a meal status is OFF, estimated plates must be 0), explain confidence based on the actual data density, and suggest actionable kitchen prep steps to minimize food waste.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Never invent fake historical metrics. Base estimates strictly on the active member count, approved leaves, meal ON/OFF status, and provided attendance history.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            targetDate: { type: Type.STRING },
            estimatedLunchPlates: { type: Type.INTEGER },
            estimatedDinnerPlates: { type: Type.INTEGER },
            confidenceLevel: { type: Type.STRING },
            rationale: { type: Type.STRING },
            prepRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: [
            'targetDate',
            'estimatedLunchPlates',
            'estimatedDinnerPlates',
            'confidenceLevel',
            'rationale',
            'prepRecommendations',
          ],
        },
      },
    });

    return { engine: 'GEMINI' as const, ...JSON.parse((response.text ?? '{}').trim()) };
  } catch {
    return computeDeterministicDemandForecast(db, targetDate);
  }
}

function buildDeterministicMonthlyDigest(db: MessWorkspaceRecord, monthStr: string) {
  const monthExpenses = db.expenses.filter((e) => e.month === monthStr);
  const expenseByCategory: Record<string, number> = {};
  let totalExpenses = 0;
  for (const exp of monthExpenses) {
    expenseByCategory[exp.category] = (expenseByCategory[exp.category] || 0) + exp.amount;
    totalExpenses += exp.amount;
  }

  const monthInvoices = db.invoices.filter((i) => i.month === monthStr);
  const totalBaseFees = monthInvoices.reduce((s, i) => s + i.baseFee, 0);
  const totalRebates = monthInvoices.reduce((s, i) => s + i.rebateAmount, 0);
  const totalRebateDays = monthInvoices.reduce((s, i) => s + i.rebateDays, 0);
  const totalExtras = monthInvoices.reduce((s, i) => s + i.extrasTotal, 0);
  const totalCollected = monthInvoices.reduce((s, i) => s + i.paidTotal, 0);
  const totalOutstanding = monthInvoices.reduce((s, i) => s + i.netPayable, 0);
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE').length;

  const statsPayload = {
    month: monthStr,
    activeMembers,
    invoiceCount: monthInvoices.length,
    totalBaseFees,
    totalRebates,
    totalRebateDays,
    totalExtras,
    totalCollected,
    totalOutstanding,
    totalExpenses,
    expenseByCategory,
    rebateRule: db.messConfig.rebateRules,
  };

  const netBilled = Math.max(0, totalBaseFees + totalExtras - totalRebates);
  const collectionPct = netBilled > 0 ? Math.round((totalCollected / netBilled) * 100) : 0;
  const operatingSurplus = totalCollected - totalExpenses;
  const rebatePctOfBase = totalBaseFees > 0 ? ((totalRebates / totalBaseFees) * 100).toFixed(1) : '0.0';

  const topCostDrivers = Object.entries(expenseByCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([cat, amt]) => {
      const share = totalExpenses > 0 ? Math.round((amt / totalExpenses) * 100) : 0;
      return `${cat}: INR ${amt.toLocaleString('en-IN')} (${share}% of monthly expenses)`;
    });

  if (topCostDrivers.length === 0) {
    topCostDrivers.push(`No categorized kitchen expenses recorded yet for ${monthStr}.`);
  }

  const unpaidInvoices = monthInvoices.filter((i) => i.netPayable > 0);
  const lowStockCount = db.inventory.filter((i) => i.quantity <= i.minThreshold).length;
  const actionItems: string[] = [];
  if (totalOutstanding > 0) {
    actionItems.push(
      `Follow up on ${unpaidInvoices.length} unpaid/partial invoice(s) totaling INR ${totalOutstanding.toLocaleString('en-IN')} via in-app reminders or Billing view.`
    );
  } else {
    actionItems.push(`All ${monthInvoices.length} invoice(s) for ${monthStr} are currently settled.`);
  }
  if (lowStockCount > 0) {
    actionItems.push(
      `Restock ${lowStockCount} low-inventory pantry item(s) before bulk grocery prices spike.`
    );
  } else {
    actionItems.push(`Keep logging daily grocery, dairy, and LPG expenses to sharpen per-plate margin tracking.`);
  }
  if (totalRebateDays > 0) {
    actionItems.push(
      `Audit ${totalRebateDays} rebated absence day(s) against Meal RSVPs so kitchen prep cuts raw ration quantities proportionally.`
    );
  } else {
    actionItems.push(`Continuous-absence rebates are set at min ${db.messConfig.rebateRules.minContinuousAbsentDays} days (${db.messConfig.rebateRules.rebateMode}).`);
  }

  return {
    engine: 'BUILTIN_ANALYTICS' as const,
    metrics: statsPayload,
    digest: {
      headline: `${monthStr} Financial Summary: INR ${totalCollected.toLocaleString('en-IN')} collected (${collectionPct}% of net billed), Operating Surplus INR ${operatingSurplus.toLocaleString('en-IN')}`,
      marginSummary: `Across ${monthInvoices.length} invoice(s) (${activeMembers} active members), net billable amount after rebates is INR ${netBilled.toLocaleString('en-IN')}. Collected INR ${totalCollected.toLocaleString('en-IN')} against INR ${totalExpenses.toLocaleString('en-IN')} logged expenses (Net cash position: INR ${operatingSurplus.toLocaleString('en-IN')}).`,
      rebateImpactAnalysis: `${totalRebateDays} qualifying absence day(s) credited INR ${totalRebates.toLocaleString('en-IN')} (${rebatePctOfBase}% of base fees) under the ${db.messConfig.rebateRules.minContinuousAbsentDays}-day continuous absence policy.`,
      topCostDrivers,
      actionItems,
    },
  };
}

export async function generateMonthlyDigest(db: MessWorkspaceRecord, monthStr: string) {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicMonthlyDigest(db, monthStr);
  }

  const monthExpenses = db.expenses.filter((e) => e.month === monthStr);
  const expenseByCategory: Record<string, number> = {};
  let totalExpenses = 0;
  for (const exp of monthExpenses) {
    expenseByCategory[exp.category] = (expenseByCategory[exp.category] || 0) + exp.amount;
    totalExpenses += exp.amount;
  }

  const monthInvoices = db.invoices.filter((i) => i.month === monthStr);
  const totalBaseFees = monthInvoices.reduce((s, i) => s + i.baseFee, 0);
  const totalRebates = monthInvoices.reduce((s, i) => s + i.rebateAmount, 0);
  const totalRebateDays = monthInvoices.reduce((s, i) => s + i.rebateDays, 0);
  const totalExtras = monthInvoices.reduce((s, i) => s + i.extrasTotal, 0);
  const totalCollected = monthInvoices.reduce((s, i) => s + i.paidTotal, 0);
  const totalOutstanding = monthInvoices.reduce((s, i) => s + i.netPayable, 0);

  const statsPayload = {
    month: monthStr,
    activeMembers: db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE').length,
    invoiceCount: monthInvoices.length,
    totalBaseFees,
    totalRebates,
    totalRebateDays,
    totalExtras,
    totalCollected,
    totalOutstanding,
    totalExpenses,
    expenseByCategory,
    rebateRule: db.messConfig.rebateRules,
  };

  const prompt = `Analyze the real monthly financial and rebate data for "${db.messConfig.name}" (${monthStr}) and provide an actionable plain-language financial digest for the Mess Admin:
${JSON.stringify(statsPayload)}`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Summarize only from the exact numbers provided. Highlight net margin, collection efficiency, rebate impact, top expense drivers, and 3 concrete operational suggestions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            marginSummary: { type: Type.STRING },
            rebateImpactAnalysis: { type: Type.STRING },
            topCostDrivers: { type: Type.ARRAY, items: { type: Type.STRING } },
            actionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['headline', 'marginSummary', 'rebateImpactAnalysis', 'topCostDrivers', 'actionItems'],
        },
      },
    });

    return {
      engine: 'GEMINI' as const,
      metrics: statsPayload,
      digest: JSON.parse((response.text ?? '{}').trim()),
    };
  } catch {
    return buildDeterministicMonthlyDigest(db, monthStr);
  }
}

export interface AutoAiMenuResult {
  targetDate: string;
  lunchItems: string[];
  dinnerItems: string[];
  dietaryNote: string;
  rationale: string;
  engine?: 'BUILTIN_ANALYTICS' | 'GEMINI';
}

function buildDeterministicTomorrowMenu(
  db: MessWorkspaceRecord,
  resolvedDate: string
): AutoAiMenuResult {
  const planRes = buildDeterministicSmartMenuPlan(db, { days: 2 });
  const chosen = planRes.plan.find((p) => p.date === resolvedDate) || planRes.plan[planRes.plan.length - 1];
  return {
    targetDate: resolvedDate,
    lunchItems: chosen.lunchItems,
    dinnerItems: chosen.dinnerItems,
    dietaryNote: chosen.jainAndVegNote,
    rationale: `Built-in Kitchen Rotation (${chosen.dayName} — ${chosen.nutritionTag}) avoiding recent repeats and honoring active diet breakdown.`,
    engine: 'BUILTIN_ANALYTICS',
  };
}

export async function generateAutonomousTomorrowMenu(
  db: MessWorkspaceRecord,
  targetDate?: string
): Promise<AutoAiMenuResult> {
  const today = getTodayIST();
  const resolvedDate = targetDate || addDays(today, 1);
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicTomorrowMenu(db, resolvedDate);
  }

  const dayName = getDayOfWeekIST(resolvedDate);
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const dietCounts = {
    VEG: activeMembers.filter((m) => m.dietaryPreference === 'VEG').length,
    NON_VEG: activeMembers.filter((m) => m.dietaryPreference === 'NON_VEG').length,
    JAIN: activeMembers.filter((m) => m.dietaryPreference === 'JAIN').length,
  };

  const recentMenus = Object.values(db.mealSchedules)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10)
    .map((m) => ({
      date: m.date,
      lunch: m.lunch.items,
      dinner: m.dinner.items,
    }));

  const pantryStock = db.inventory.slice(0, 25).map((i) => ({
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
    lowStock: i.quantity <= i.minThreshold,
  }));

  const recentFeedback = db.feedback
    .slice(-15)
    .map((f) => ({ meal: f.mealType, rating: f.rating, comment: f.comment }));

  const prompt = `You are the Autonomous Kitchen Menu AI for "${db.messConfig.name}".
Plan a balanced Indian hostel/PG mess menu for ${resolvedDate} (${dayName}).
Active member diets: ${JSON.stringify(dietCounts)}.
Available pantry stock: ${JSON.stringify(pantryStock)}.
Recent menus (avoid repeating main curries consecutively): ${JSON.stringify(recentMenus)}.
Recent diner feedback: ${JSON.stringify(recentFeedback)}.

Return 4-5 practical items for Lunch, 4-5 practical items for Dinner, a brief Jain/Veg kitchen prep note, and a 1-sentence rationale.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Return strictly valid JSON matching the schema. Suggest authentic, cost-effective Indian mess dishes grounded in available stock and member feedback.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            lunchItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            dinnerItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            dietaryNote: { type: Type.STRING },
            rationale: { type: Type.STRING },
          },
          required: ['lunchItems', 'dinnerItems', 'dietaryNote', 'rationale'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      lunchItems?: string[];
      dinnerItems?: string[];
      dietaryNote?: string;
      rationale?: string;
    };

    return {
      targetDate: resolvedDate,
      lunchItems: Array.isArray(parsed.lunchItems) ? parsed.lunchItems.slice(0, 8) : [],
      dinnerItems: Array.isArray(parsed.dinnerItems) ? parsed.dinnerItems.slice(0, 8) : [],
      dietaryNote: typeof parsed.dietaryNote === 'string' ? parsed.dietaryNote : '',
      rationale: typeof parsed.rationale === 'string' ? parsed.rationale : '',
      engine: 'GEMINI',
    };
  } catch {
    return buildDeterministicTomorrowMenu(db, resolvedDate);
  }
}

export interface AutoAiOpsGuardResult {
  date: string;
  predictedLunchPlates: number;
  predictedDinnerPlates: number;
  wasteSavingsNote: string;
  expenseWatchAlert: string;
  chefActionItems: string[];
  briefingSummary: string;
  engine?: 'BUILTIN_ANALYTICS' | 'GEMINI';
}

function buildDeterministicOpsGuardBriefing(
  db: MessWorkspaceRecord,
  today: string
): AutoAiOpsGuardResult {
  const forecast = computeDeterministicDemandForecast(db, today);
  const currentMonth = today.slice(0, 7);
  const monthExpenses = db.expenses.filter((e) => e.month === currentMonth);
  const totalMonthExpense = monthExpenses.reduce((s, e) => s + e.amount, 0);

  const approvedLeavesToday = db.leaves.filter(
    (l) => l.status === 'APPROVED' && l.startDate <= today && l.endDate >= today
  ).length;
  const rsvpsToday = db.mealRsvps.filter((r) => r.date === today);
  const lunchSkips = rsvpsToday.filter((r) => r.mealType === 'LUNCH' && r.choice === 'SKIP').length;
  const dinnerSkips = rsvpsToday.filter((r) => r.mealType === 'DINNER' && r.choice === 'SKIP').length;
  const lunchParcels = rsvpsToday.filter(
    (r) => r.mealType === 'LUNCH' && r.choice === 'EAT' && r.diningMode === 'TIFFIN_PARCEL'
  ).length;
  const dinnerParcels = rsvpsToday.filter(
    (r) => r.mealType === 'DINNER' && r.choice === 'EAT' && r.diningMode === 'TIFFIN_PARCEL'
  ).length;

  const lowStock = db.inventory
    .filter((i) => i.quantity <= i.minThreshold)
    .map((i) => `${i.name} (${i.quantity} ${i.unit})`);

  const lowFeedbackCount = db.feedback.filter((f) => f.rating <= 3 && f.date >= addDays(today, -7)).length;

  const chefActionItems: string[] = [
    `Prep ${forecast.estimatedLunchPlates} Lunch plates (${lunchParcels} tiffin) & ${forecast.estimatedDinnerPlates} Dinner plates (${dinnerParcels} tiffin).`,
  ];
  if (lowStock.length > 0) {
    chefActionItems.push(`Restock alert: ${lowStock.slice(0, 4).join(', ')}.`);
  }
  if (lowFeedbackCount > 0) {
    chefActionItems.push(`Review ${lowFeedbackCount} rating(s) <=3★ from past 7 days before finalizing spice/oil balance.`);
  }
  if (chefActionItems.length < 2) {
    chefActionItems.push('Verify counter Daily QR display and cutoff timings before meal bell.');
  }

  return {
    date: today,
    predictedLunchPlates: forecast.estimatedLunchPlates,
    predictedDinnerPlates: forecast.estimatedDinnerPlates,
    wasteSavingsNote: `${approvedLeavesToday} leave(s), ${lunchSkips} Lunch skip(s), and ${dinnerSkips} Dinner skip(s) trimmed unnecessary plate prep today.`,
    expenseWatchAlert:
      lowStock.length > 0
        ? `${lowStock.length} pantry item(s) below threshold; ${currentMonth} spend stands at INR ${totalMonthExpense.toLocaleString('en-IN')}.`
        : `${currentMonth} logged spend is INR ${totalMonthExpense.toLocaleString('en-IN')} with all tracked pantry staples above minimum threshold.`,
    chefActionItems,
    briefingSummary: `Built-in Ops Guard estimated ${forecast.estimatedLunchPlates} Lunch and ${forecast.estimatedDinnerPlates} Dinner plates for ${today} using live roster, leaves, and RSVP skips.`,
    engine: 'BUILTIN_ANALYTICS',
  };
}

export async function generateAutonomousOpsGuardBriefing(
  db: MessWorkspaceRecord,
  targetDate?: string
): Promise<AutoAiOpsGuardResult> {
  const today = targetDate || getTodayIST();
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicOpsGuardBriefing(db, today);
  }

  const currentMonth = today.slice(0, 7);
  const activeMembers = db.users.filter((u) => u.role === 'MEMBER' && u.status === 'ACTIVE');
  const lunchEligible = activeMembers.filter((m) => m.mealPlanType !== 'DINNER_ONLY').length;
  const dinnerEligible = activeMembers.filter((m) => m.mealPlanType !== 'LUNCH_ONLY').length;

  const approvedLeavesToday = db.leaves.filter(
    (l) => l.status === 'APPROVED' && l.startDate <= today && l.endDate >= today
  ).length;

  const rsvpsToday = db.mealRsvps.filter((r) => r.date === today);
  const lunchSkips = rsvpsToday.filter((r) => r.mealType === 'LUNCH' && r.choice === 'SKIP').length;
  const dinnerSkips = rsvpsToday.filter((r) => r.mealType === 'DINNER' && r.choice === 'SKIP').length;
  const lunchParcels = rsvpsToday.filter((r) => r.mealType === 'LUNCH' && r.diningMode === 'TIFFIN_PARCEL').length;
  const dinnerParcels = rsvpsToday.filter((r) => r.mealType === 'DINNER' && r.diningMode === 'TIFFIN_PARCEL').length;

  const monthExpenses = db.expenses.filter((e) => e.month === currentMonth);
  const totalMonthExpense = monthExpenses.reduce((s, e) => s + e.amount, 0);
  const recentExpenses = monthExpenses.slice(-10).map((e) => ({
    date: e.date,
    cat: e.category,
    amount: e.amount,
    desc: e.description,
  }));

  const lowStock = db.inventory
    .filter((i) => i.quantity <= i.minThreshold)
    .map((i) => `${i.name} (${i.quantity} ${i.unit}, min ${i.minThreshold})`);

  const lowFeedback = db.feedback
    .filter((f) => f.rating <= 3)
    .slice(-8)
    .map((f) => ({ meal: f.mealType, rating: f.rating, comment: f.comment }));

  const recentAttendance = db.attendance
    .slice(-60)
    .reduce<Record<string, { present: number; lunch: number; dinner: number }>>((acc, a) => {
      if (!acc[a.date]) acc[a.date] = { present: 0, lunch: 0, dinner: 0 };
      if (a.status === 'PRESENT') acc[a.date].present += 1;
      if (a.lunchCheckIn) acc[a.date].lunch += 1;
      if (a.dinnerCheckIn) acc[a.date].dinner += 1;
      return acc;
    }, {});

  const prompt = `You are the Autonomous Mess Ops, Waste & Expense Guard AI for "${db.messConfig.name}".
Date (IST): ${today} (${getDayOfWeekIST(today)}).
Active Members: ${activeMembers.length} (Lunch eligible: ${lunchEligible}, Dinner eligible: ${dinnerEligible}).
Approved Leaves Today: ${approvedLeavesToday}.
RSVPs Today: Lunch skips=${lunchSkips}, Dinner skips=${dinnerSkips}, Tiffin Parcels L=${lunchParcels}/D=${dinnerParcels}.
Recent Attendance Summary: ${JSON.stringify(recentAttendance)}.
Month (${currentMonth}) Expenses Total: INR ${totalMonthExpense}. Recent expenses: ${JSON.stringify(recentExpenses)}.
Low-Stock Pantry Items: ${JSON.stringify(lowStock)}.
Recent Low Ratings (<=3★): ${JSON.stringify(lowFeedback)}.

Compute realistic Lunch and Dinner plate counts, identify food-waste prevention savings, flag any cost/stock watchpoint, list 2-3 immediate chef/admin action items, and summarize in 2 crisp sentences.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'Ground every number and alert strictly in the provided operational snapshot. Do not invent unrecorded expenses or feedback.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            predictedLunchPlates: { type: Type.INTEGER },
            predictedDinnerPlates: { type: Type.INTEGER },
            wasteSavingsNote: { type: Type.STRING },
            expenseWatchAlert: { type: Type.STRING },
            chefActionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            briefingSummary: { type: Type.STRING },
          },
          required: [
            'predictedLunchPlates',
            'predictedDinnerPlates',
            'wasteSavingsNote',
            'expenseWatchAlert',
            'chefActionItems',
            'briefingSummary',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<AutoAiOpsGuardResult>;
    return {
      date: today,
      predictedLunchPlates: Math.max(0, Math.round(Number(parsed.predictedLunchPlates) || 0)),
      predictedDinnerPlates: Math.max(0, Math.round(Number(parsed.predictedDinnerPlates) || 0)),
      wasteSavingsNote: typeof parsed.wasteSavingsNote === 'string' ? parsed.wasteSavingsNote : '',
      expenseWatchAlert: typeof parsed.expenseWatchAlert === 'string' ? parsed.expenseWatchAlert : '',
      chefActionItems: Array.isArray(parsed.chefActionItems) ? parsed.chefActionItems.slice(0, 5) : [],
      briefingSummary: typeof parsed.briefingSummary === 'string' ? parsed.briefingSummary : '',
      engine: 'GEMINI',
    };
  } catch {
    return buildDeterministicOpsGuardBriefing(db, today);
  }
}
