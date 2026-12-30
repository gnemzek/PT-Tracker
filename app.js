// TODO: Replace with your deployed Google Apps Script Web App URL
const API_URL = "https://script.google.com/macros/s/AKfycbyQdr7MxVGU82ci_8uVY2_lk2u_4CzWuoOvEW2g9MAU-_IfdKQW0T2H72bxN6fLKA11/exec";

// Global App State
let appState = {
    exercises: [],
    completedIds: new Set(),
    monthlyHistory: {},
    categoryCounts: {},
    milestones: { categories: {}, exercises: {}, goalDays: 0 },
    calendarViewDate: new Date()
};

let trendChart = null;
let categoryChart = null;

//  Initialize App on Load
document.addEventListener("DOMContentLoaded", () => {
    displayTodayDate();
    setupCalendarNav();
    loadData();
});

function setupCalendarNav() {
    const prevBtn = document.getElementById("prev-month-btn");
    const nextBtn = document.getElementById("next-month-btn");

    if (prevBtn) {
        prevBtn.addEventListener("click", () => {
            appState.calendarViewDate.setMonth(appState.calendarViewDate.getMonth() - 1);
            renderCalendar();
        });
    }

    if (nextBtn) {
        nextBtn.addEventListener("click", () => {
            appState.calendarViewDate.setMonth(appState.calendarViewDate.getMonth() + 1);
            renderCalendar();
        });
    }
}


function displayTodayDate() {
    const options = { weekday: "long", month: "short", day: "numeric" };
    document.getElementById("current-date").textContent =
        new Date().toLocaleDateString("en-US", options);
    syncHeaderWithTodayColor()
}

// Helper: Get local YYYY-MM-DD (avoids UTC evening rollover bugs)
function getLocalDateString() {
    return new Date().toLocaleDateString("en-CA");
}

// 2. Expand exercises with multiple sets into individual checklist rows
function expandExerciseSets(rawExercises) {
    const expanded = [];

    rawExercises.forEach((ex) => {
        const numSets = parseInt(ex.sets, 10) || 1;

        if (numSets <= 1) {
            expanded.push({
                ...ex,
                instanceId: `${ex.id}-set1`,
                setLabel: ""
            });
        } else {
            for (let i = 1; i <= numSets; i++) {
                expanded.push({
                    ...ex,
                    instanceId: `${ex.id}-set${i}`,
                    setLabel: `Set ${i} of ${numSets}`
                });
            }
        }
    });

    return expanded;
}

//  Format subtitle (e.g., "Set 1 of 3 • 10 reps • 5s hold")
function formatSubtitle(ex, completedCount, totalSets) {
    const parts = [];

    if (totalSets > 1) {
        if (completedCount >= totalSets) {
            parts.push(`All ${totalSets} sets done`);
        } else {
            parts.push(`Set ${completedCount + 1} of ${totalSets}`);
        }
    }

    if (ex.reps) parts.push(`${ex.reps} reps`);
    if (ex.time) parts.push(`${ex.time}`);
    return parts.join(" • ");
}

// Load & Expand Data
async function loadData() {
    try {
        let rawExercises = [];


        if (API_URL !== "YOUR_APPS_SCRIPT_WEB_APP_URL") {
            const response = await fetch(`${API_URL}?today=${getLocalDateString()}`);
            const data = await response.json();

            rawExercises = data.exercises.slice(1).map((row, index) => ({
                id: row[0] ? String(row[0]).trim() : `row${index + 1}`,
                name: row[1],
                frequency: row[2],
                time: row[3],
                reps: row[4],
                sets: parseInt(row[5], 10) || 1,
                category: row[6],
                isBonus:
                    String(row[7]).toLowerCase() === "true" ||
                    row[7] === true ||
                    String(row[7]).toLowerCase() === "yes"
            }));

            if (Array.isArray(data.completedIds)) {
                appState.completedIds = new Set(data.completedIds);
            }
            if (data.monthlyHistory) {
                appState.monthlyHistory = data.monthlyHistory;
            }
            if (data.categoryCounts) {
                appState.categoryCounts = data.categoryCounts;
            }
            if (data.milestones) {
                appState.milestones = data.milestones;
            }

        } else {
            // Mock Data
            rawExercises = [
                { id: "1", name: "Quad Sets", frequency: "Daily", time: "5s hold", reps: "10", sets: 4, category: "Strength", isBonus: false },
                { id: "2", name: "Heel Slides", frequency: "Daily", time: "", reps: "15", sets: 2, category: "Mobility", isBonus: false },
                { id: "3", name: "Balance Board", frequency: "Daily", time: "1 min", reps: "", sets: 1, category: "Stability", isBonus: true },
                { id: "4", name: "Stationary Bike", frequency: "Weekly", time: "15 mins", reps: "", sets: 3, category: "Cardio", isBonus: true }
            ];
            appState.monthlyHistory = {
                "2026-12-02": 100,
                "2026-12-03": 95,
                "2026-12-05": 60, // Under 85%, stays uncolored
                "2026-12-08": 90,
                "2026-12-12": 100,
                "2026-12-19": 80, // Under 85%, stays uncolored
                "2026-12-24": 95
            };
        }

        appState.exercises = rawExercises;
        renderTasks();
        updateProgressUI();
    } catch (error) {
        console.error("Failed to load PT data:", error);
    }
}

// Helper: Count how many sets of a given exercise are in completedIds
function getCompletedSetCount(ex) {
    let count = 0;
    for (let i = 1; i <= ex.sets; i++) {
        if (appState.completedIds.has(`${ex.id}-set${i}`)) {
            count++;
        }
    }
    return count;
}

// Render Tasks (Auto-sorts completed items to the bottom)
function renderTasks() {
    const dailyContainer = document.getElementById("daily-list");
    const bonusContainer = document.getElementById("bonus-list");

    dailyContainer.innerHTML = "";
    bonusContainer.innerHTML = "";

    // Sort: exercises with remaining sets stay at top; fully finished exercises sink to bottom
    const sortedExercises = [...appState.exercises].sort((a, b) => {
        const aFinished = getCompletedSetCount(a) >= a.sets ? 1 : 0;
        const bFinished = getCompletedSetCount(b) >= b.sets ? 1 : 0;
        return aFinished - bFinished;
    });

    sortedExercises.forEach((ex) => {
        const completedCount = getCompletedSetCount(ex);
        const isFullyDone = completedCount >= ex.sets;
        const subtitle = formatSubtitle(ex, completedCount, ex.sets);

        const itemDiv = document.createElement("div");
        itemDiv.className = `task-item ${isFullyDone ? "completed" : ""}`;

        const categoryBadges = ex.category
            ? String(ex.category)
                .split(/[\s,]+/)
                .filter(Boolean)
                .map((word) => `<span class="badge badge-cat badge-${word}">${word}</span>`)
                .join("")
            : "";

        // Show a small "Undo" button if at least 1 set of a multi-set exercise is done
        const undoBtn =
            ex.sets > 1 && completedCount > 0
                ? `<button type="button" class="undo-btn" title="Undo last set">Undo</button>`
                : "";

        itemDiv.innerHTML = `
      <input type="checkbox" id="chk-${ex.id}" ${isFullyDone ? "checked" : ""}>
      <div class="task-details">
        <div class="task-header-row">
          <span class="task-title">${ex.name}</span>
          ${undoBtn}
        </div>
        <div class="task-meta">
          ${subtitle ? `<span class="task-notes">${subtitle}</span>` : ""}
        </div>
      </div>
      <div class="badges-container">
          ${categoryBadges}
      </div>
    `;

        // Handle Undo button tap separately so it doesn't trigger the row click
        const undoElement = itemDiv.querySelector(".undo-btn");
        if (undoElement) {
            undoElement.addEventListener("click", (e) => {
                e.stopPropagation();
                handleSetStep(ex, -1);
            });
        }

        // Handle Row / Checkbox tap
        itemDiv.addEventListener("click", (e) => {
            if (e.target.classList.contains("undo-btn")) return;

            if (isFullyDone) {
                // Unchecking a finished single-set task resets it; multi-set tasks use Undo
                if (ex.sets === 1) handleSetStep(ex, -1);
            } else {
                handleSetStep(ex, 1);
            }
        });

        if (ex.isBonus) {
            bonusContainer.appendChild(itemDiv);
        } else {
            dailyContainer.appendChild(itemDiv);
        }
    });

    bonusContainer.parentElement.style.display =
        bonusContainer.children.length === 0 ? "none" : "block";
}

async function handleSetStep(ex, direction) {
    const currentCount = getCompletedSetCount(ex);
    let targetSetNumber;
    let isCompleted;

    if (direction === 1 && currentCount < ex.sets) {
        targetSetNumber = currentCount + 1;
        isCompleted = true;
        appState.completedIds.add(`${ex.id}-set${targetSetNumber}`);
    } else if (direction === -1 && currentCount > 0) {
        targetSetNumber = currentCount;
        isCompleted = false;
        appState.completedIds.delete(`${ex.id}-set${targetSetNumber}`);
    } else {
        return;
    }

    if (ex.category) {
        String(ex.category)
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean)
            .forEach((cat) => {
                const current = appState.categoryCounts[cat] || 0;
                appState.categoryCounts[cat] = Math.max(0, current + (isCompleted ? 1 : -1));
            });
    }

    const delta = isCompleted ? 1 : -1;

    // Update live exercise milestone count
    appState.milestones.exercises[ex.id] = Math.max(
        0,
        (appState.milestones.exercises[ex.id] || 0) + delta
    );

    // Update live category milestone counts
    if (ex.category) {
        String(ex.category)
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean)
            .forEach((cat) => {
                appState.milestones.categories[cat] = Math.max(
                    0,
                    (appState.milestones.categories[cat] || 0) + delta
                );
            });
    }

    renderTasks();
    updateProgressUI();

    const payload = {
        date: getLocalDateString(),
        instanceId: `${ex.id}-set${targetSetNumber}`,
        exerciseId: ex.id,
        frequency: ex.frequency,
        completed: isCompleted,
        dailyPercent: appState.monthlyHistory[getLocalDateString()] || 0
    };

    if (API_URL === "YOUR_APPS_SCRIPT_WEB_APP_URL") {
        console.log("Mock Sync Payload:", payload);
        return;
    }

    try {
        await fetch(API_URL, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain" },
            body: JSON.stringify(payload)
        });
    } catch (error) {
        console.error("Failed to sync set:", error);
    }
}

// Handle Check-offs & Sync to Google Sheets
async function handleToggle(item, isChecked) {
    // Optimistic UI update
    if (isChecked) {
        appState.completedIds.add(item.instanceId);
    } else {
        appState.completedIds.delete(item.instanceId);
    }

    renderTasks();
    updateProgressUI();

    const payload = {
        date: getLocalDateString(),
        instanceId: item.instanceId,
        exerciseId: item.id,
        frequency: item.frequency,
        completed: isChecked
    };

    if (API_URL === "YOUR_APPS_SCRIPT_WEB_APP_URL") {
        console.log("Mock Sync Payload:", payload);
        return;
    }

    try {
        // mode: "no-cors" prevents Google Apps Script redirect CORS errors on Android Chrome
        await fetch(API_URL, {
            method: "POST",
            mode: "no-cors",
            headers: {
                "Content-Type": "text/plain"
            },
            body: JSON.stringify(payload)
        });
    } catch (error) {
        console.error("Failed to sync check-off:", error);
    }
}

function renderCalendar() {
    const grid = document.getElementById("calendar-grid");
    const monthLabel = document.getElementById("calendar-month-label");
    const nextBtn = document.getElementById("next-month-btn");
    if (!grid) return;

    const viewDate = appState.calendarViewDate;
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();

    const now = new Date();
    const todayStr = getLocalDateString();

    // Disable "Next" arrow if currently viewing this month or later
    if (nextBtn) {
        const isCurrentMonth =
            year === now.getFullYear() && month === now.getMonth();
        nextBtn.disabled = isCurrentMonth;
    }

    // Display e.g. "November 2026"
    monthLabel.textContent = new Date(year, month, 1).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric"
    });

    grid.innerHTML = "";

    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < firstDayOfWeek; i++) {
        const emptyCell = document.createElement("div");
        emptyCell.className = "cal-day empty";
        grid.appendChild(emptyCell);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateObj = new Date(year, month, day);
        const dateStr = dateObj.toLocaleDateString("en-CA");
        const percent = appState.monthlyHistory[dateStr] || 0;

        const cell = document.createElement("div");
        cell.className = "cal-day";
        cell.textContent = day;

        if (dateStr === todayStr) {
            cell.classList.add("today");
        }

        if (percent >= 85) {
            const colorIndex = (day - 1) % 8;
            cell.classList.add("hit-goal", `rainbow-${colorIndex}`);
        }

        grid.appendChild(cell);
    }
}

function renderCharts() {
    if (typeof Chart === "undefined") return;

    renderTrendChart();
    renderCategoryChart();
}

function renderCategoryChart() {
    const ctx = document.getElementById("category-chart");
    if (!ctx) return;

    // Sort categories from highest sets to lowest
    const entries = Object.entries(appState.categoryCounts).sort((a, b) => b[1] - a[1]);
    const labels = entries.map(([cat]) => cat);
    const values = entries.map(([, count]) => count);

    // Distinct color per category name
    const catColorMap = {
        Mobility: "#3b82f6",   // Blue
        Extension: "#14b8a6",  // Teal
        Flexion: "#6366f1",    // Indigo
        Strength: "#ef4444",   // Red
        Quad: "#f97316",       // Orange
        Holistic: "#a855f7",   // Purple
        Nutrition: "#22c55e",  // Green
        Mindset: "#eab308"     // Yellow
    };

    const barColors = labels.map((cat) => catColorMap[cat] || "#64748b");

    if (categoryChart) {
        categoryChart.destroy();
    }

    categoryChart = new Chart(ctx, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [
                {
                    data: values,
                    backgroundColor: barColors,
                    borderRadius: 4
                }
            ]
        },
        options: {
            indexAxis: "y", // Makes the bars horizontal!
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.parsed.x} sets`
                    }
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    ticks: { precision: 0 },
                    grid: { color: "#e2e8f0" }
                },
                y: {
                    grid: { display: false },
                    ticks: { font: { size: 11, weight: "600" } }
                }
            }
        }
    });
}

function renderTrendChart() {
    const ctx = document.getElementById("trend-chart");
    if (!ctx) return;

    const labels = [];
    const values = [];
    const barColors = [];

    // Build the last 14 days (oldest -> today)
    for (let i = 13; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toLocaleDateString("en-CA");
        const pct = appState.monthlyHistory[dateStr] || 0;

        labels.push(d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" }));
        values.push(pct);
        // Green if >= 80% goal hit, soft blue if under
        barColors.push(pct >= 85 ? "#22c55e" : "#959a9f");
    }

    if (trendChart) {
        trendChart.destroy();
    }

    trendChart = new Chart(ctx, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [
                {
                    data: values,
                    backgroundColor: barColors,
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => `${context.parsed.y}%`
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        stepSize: 20,
                        callback: (val) => `${val}%`
                    },
                    grid: { color: "#e2e8f0" }
                },
                x: {
                    grid: { display: false },
                    ticks: { font: { size: 10 } }
                }
            }
        }
    });
}

const RAINBOW_HEX = [
    "#ef4444", // 0: Red
    "#f97316", // 1: Orange
    "#eab308", // 2: Yellow
    "#22c55e", // 3: Green
    "#14b8a6", // 4: Teal
    "#3b82f6", // 5: Blue
    "#6366f1", // 6: Indigo
    "#a855f7"  // 7: Violet
];

function syncHeaderWithTodayColor() {
    const header = document.querySelector(".app-header");
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (!header) return;

    const todayDayNumber = new Date().getDate(); // 1 - 31
    const colorIndex = (todayDayNumber - 1) % 8;

    // Remove any existing rainbow class and apply today's
    header.classList.remove(...RAINBOW_HEX.map((_, i) => `rainbow-${i}`));
    header.classList.add(`rainbow-${colorIndex}`);

    // Also tint the Android Chrome status bar at the very top of your phone screen
    if (themeMeta) {
        themeMeta.setAttribute("content", RAINBOW_HEX[colorIndex]);
    }
}


// Update Progress Bar 
function updateProgressUI() {
    let totalCoreSets = 0;
    let completedCoreSets = 0;
    let completedBonusSets = 0;

    appState.exercises.forEach((ex) => {
        const done = getCompletedSetCount(ex);
        if (ex.isBonus) {
            completedBonusSets += done;
        } else {
            totalCoreSets += ex.sets;
            completedCoreSets += done;
        }
    });

    const basePercent = totalCoreSets === 0 ? 0 : Math.round((completedCoreSets / totalCoreSets) * 100);
    const bonusSetsPercentage = completedBonusSets / 2;
    // Add +.5% per completed bonus set, capped at 100%
    const totalPercent = Math.min(basePercent + bonusSetsPercentage, 100);

    const bonusText =
        completedBonusSets > 0 ? ` (${bonusSetsPercentage}% from bonus)` : "";
    document.getElementById("progress-percent").textContent = `${totalPercent}%${bonusText}`;
    document.getElementById("progress-fill").style.width = `${totalPercent}%`;

    // Update today's percentage in the Monthly Calendar
    appState.monthlyHistory[getLocalDateString()] = totalPercent;
    renderCalendar();
    renderCharts();
    renderBadges();
}

const TIER_META = [
    { name: "Locked", className: "tier-locked" },
    { name: "Bronze", className: "tier-bronze" },
    { name: "Silver", className: "tier-silver" },
    { name: "Gold", className: "tier-gold" },
    { name: "Platinum", className: "tier-platinum" }
];

const BADGE_DEFINITIONS = [
    {
        id: "quad-master",
        title: "Quad Sets",
        icon: "🦵",
        type: "category",
        key: "Quad",
        tiers: [50, 100, 250, 500]
    },
    {
        id: "mobility-master",
        title: "Mobility Sets",
        icon: "🌊",
        type: "category",
        key: "Mobility",
        tiers: [50, 150, 300, 600]
    },
    {
        id: "extension-master",
        title: "Extension Sets",
        icon: "📏",
        type: "category",
        key: "Extension",
        tiers: [50, 100, 250, 500]
    },
    {
        id: "flexion-master",
        title: "Flexion Sets",
        icon: "🔄",
        type: "category",
        key: "Flexion",
        tiers: [50, 100, 250, 500]
    },
    {
        id: "strength-master",
        title: "Strength Sets",
        icon: "💪",
        type: "category",
        key: "Strength",
        tiers: [50, 100, 250, 500]
    },
    {
        id: "bike-master",
        title: "Biking Sessions",
        icon: "🚴",
        type: "exercise",
        key: "bike",
        tiers: [10, 25, 50, 100]
    },
    {
        id: "goal-streak",
        title: "85%+ Goal Days",
        icon: "🔥",
        type: "goalDays",
        tiers: [7, 15, 30, 60]
    },
    {
        id: "nutrition-master",
        title: "Nutrition & Fuel",
        icon: "🥤",
        type: "category",
        key: "Nutrition",
        tiers: [14, 30, 60, 100]
    }
];

function renderBadges() {
    const grid = document.getElementById("badges-grid");
    const counterEl = document.getElementById("badges-unlocked-count");
    if (!grid) return;

    grid.innerHTML = "";
    let totalTiersEarned = 0;
    const maxPossibleTiers = BADGE_DEFINITIONS.length * 4;

    BADGE_DEFINITIONS.forEach((badge) => {
        let current = 0;
        if (badge.type === "category") {
            current = appState.milestones.categories[badge.key] || 0;
        } else if (badge.type === "exercise") {
            current = appState.milestones.exercises[badge.key] || 0;
        } else if (badge.type === "goalDays") {
            current = appState.milestones.goalDays || 0;
        }

        // Determine tier level (0 = Locked, 1 = Bronze, 2 = Silver, 3 = Gold, 4 = Platinum)
        let tierLevel = 0;
        for (let i = 0; i < badge.tiers.length; i++) {
            if (current >= badge.tiers[i]) {
                tierLevel = i + 1;
            }
        }

        totalTiersEarned += tierLevel;
        const tierInfo = TIER_META[tierLevel];

        // Calculate progress toward the NEXT tier
        const isMaxed = tierLevel >= badge.tiers.length;
        const nextTarget = isMaxed
            ? badge.tiers[badge.tiers.length - 1]
            : badge.tiers[tierLevel];
        const barPercent = isMaxed
            ? 100
            : Math.min(Math.round((current / nextTarget) * 100), 100);

        const progressLabel = isMaxed
            ? `${current} total (Maxed!)`
            : `${current} / ${nextTarget}`;

        const card = document.createElement("div");
        card.className = `milestone-card ${tierInfo.className}`;
        card.innerHTML = `
      <span class="tier-pill">${tierInfo.name}</span>
      <span class="milestone-icon">${badge.icon}</span>
      <span class="milestone-title">${badge.title}</span>
      <span class="milestone-progress">${progressLabel}</span>
      <div class="badge-bar-track">
        <div class="badge-bar-fill" style="width: ${barPercent}%;"></div>
      </div>
    `;

        grid.appendChild(card);
    });

    if (counterEl) {
        counterEl.textContent = `${totalTiersEarned} / ${maxPossibleTiers} Tiers`;
    }
}



