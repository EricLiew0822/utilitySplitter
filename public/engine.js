/**
 * UtilitySplit — shared calculation engine.
 *
 * Pure function: takes the saved app state and returns every figure the UI,
 * WhatsApp report and A4 invoice need. Used by both index.html (app.js) and
 * invoice.html so the two can never disagree.
 *
 * Unusual cases handled here:
 *  - Partial-month stays: tenant.days (blank = full cycle) weights their share of
 *    common electricity, water and their room's AC.
 *  - Meter replaced / rolled over: room.meterReplaced with oldMeterFinal and
 *    newMeterStart adds the two meter segments together.
 *  - Vacant room: a room with no named tenant has its AC cost either shared across
 *    the house (room.vacantPolicy = "shared") or billed to a Landlord row ("landlord").
 *  - Custom adjustments: tenant.extra (+ charge / − credit) is added to that tenant
 *    and balanced against everyone's common share, so the house still collects the bill.
 *  - Water exemption: tenant.waterExempt removes them from the water split.
 *  - Shortfalls: the carryover balance is signed; a negative balance is a shortfall
 *    that the next month adds back to the bill.
 */
(function (global) {
  "use strict";

  const DEFAULT_CYCLE_DAYS = 30;
  const LANDLORD_NAME = "Landlord";

  function hasVal(v) {
    return v !== "" && v !== null && v !== undefined && Number.isFinite(parseFloat(v));
  }

  function num(v, fallback = 0) {
    return hasVal(v) ? parseFloat(v) : fallback;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function tenantName(t) {
    if (t && typeof t === "object") return String(t.name || "").trim();
    return String(t || "").trim();
  }

  function emptyAdjust() {
    return { days: "", waterExempt: false, extra: "", note: "" };
  }

  /** Room kWh, including the two-segment case when the meter was replaced. */
  function roomUsage(r) {
    const prev = num(r.prevMeter);
    const curr = num(r.currMeter);
    if (r.meterReplaced) {
      if (!hasVal(r.oldMeterFinal)) {
        // Not enough information yet: don't count the old meter's reading as new-meter usage.
        return { prev, curr, oldFinal: "", newStart: num(r.newMeterStart, 0), oldSegment: 0, newSegment: 0, kwh: 0, wentBackwards: false, incomplete: true };
      }
      const oldFinal = num(r.oldMeterFinal);
      const newStart = num(r.newMeterStart, 0);
      const oldSegment = Math.max(0, oldFinal - prev);
      const newSegment = Math.max(0, curr - newStart);
      return { prev, curr, oldFinal, newStart, oldSegment, newSegment, kwh: oldSegment + newSegment, wentBackwards: false };
    }
    const wentBackwards = hasVal(r.prevMeter) && hasVal(r.currMeter) && curr < prev;
    return { prev, curr, kwh: Math.max(0, curr - prev), wentBackwards };
  }

  /** Split `amount` across `people` in proportion to `weightOf(p)`; equal split if all weights are 0. */
  function splitByWeight(amount, people, weightOf) {
    const total = people.reduce((s, p) => s + weightOf(p), 0);
    if (people.length === 0) return new Map();
    const out = new Map();
    people.forEach(p => {
      out.set(p, total > 0 ? (amount * weightOf(p)) / total : amount / people.length);
    });
    return out;
  }

  function computeSplit(state) {
    const s = state || {};
    const warnings = [];
    const warn = (level, text) => warnings.push({ level, text });

    const electricAmount = num(s.electricAmount);
    const prevBalance = num(s.prevBalance); // positive = surplus to deduct, negative = shortfall to add
    const totalKwh = num(s.totalKwh);
    const waterAmount = num(s.waterAmount);
    const rateMode = s.rateMode || "ceil";
    const manualRate = num(s.manualRate);
    const cycleDays = Math.max(1, Math.round(num(s.cycleDays, DEFAULT_CYCLE_DAYS)));

    // 1. Effective unit rate
    const netElectric = Math.max(0, electricAmount - prevBalance);
    const rawRate = totalKwh > 0 ? netElectric / totalKwh : 0;
    let unitRate;
    if (rateMode === "manual") unitRate = manualRate;
    else if (rateMode === "exact") unitRate = rawRate;
    else unitRate = Math.ceil(rawRate * 100) / 100;

    if (electricAmount > 0 && totalKwh <= 0) {
      warn("error", "Main meter usage is 0 kWh, so the electricity rate is RM 0. Enter the kWh from your TNB bill.");
    }
    if (prevBalance > electricAmount && electricAmount > 0) {
      warn("warn", `Last month's balance (RM ${prevBalance.toFixed(2)}) is larger than the electric bill. Only RM ${electricAmount.toFixed(2)} of it is used this month.`);
    }

    // 2. Rooms, tenants and their weights
    const people = []; // one object per named tenant
    const roomCalculations = [];
    const nameCount = new Map();

    (Array.isArray(s.rooms) ? s.rooms : []).forEach((r, idx) => {
      const name = (r.name && String(r.name).trim()) ? String(r.name).trim() : `Room ${idx + 1}`;
      const usage = roomUsage(r);
      const roomCost = usage.kwh * unitRate;

      if (usage.wentBackwards) {
        warn("warn", `${name}: current reading (${usage.curr}) is lower than previous (${usage.prev}), so usage counts as 0 kWh. If the meter was replaced or reset, tick "Meter replaced or reset this cycle" on this room.`);
      }
      if (usage.incomplete) {
        warn("warn", `${name}: meter marked as replaced. Enter the old meter's final reading and the new meter's readings; usage counts as 0 kWh until then.`);
      } else if (r.meterReplaced && !hasVal(r.currMeter)) {
        warn("warn", `${name}: meter marked as replaced but the new meter's current reading is empty.`);
      }

      const tenantsRaw = Array.isArray(r.tenants) ? r.tenants : [];
      const adjustList = Array.isArray(r.adjust) ? r.adjust : [];
      const roomPeople = [];
      tenantsRaw.forEach((t, tIdx) => {
        const tName = tenantName(t);
        if (!tName) return;
        const adj = Object.assign(emptyAdjust(), adjustList[tIdx] || {});
        let days = hasVal(adj.days) ? num(adj.days) : cycleDays;
        if (days > cycleDays) {
          warn("warn", `${tName}: ${days} days stayed is more than the ${cycleDays}-day cycle, so it counts as the full cycle.`);
          days = cycleDays;
        }
        if (days < 0) days = 0;
        const person = {
          tenant: tName,
          room: name,
          roomId: r.id,
          days,
          weight: days / cycleDays,
          partial: days < cycleDays,
          waterExempt: !!adj.waterExempt,
          extra: num(adj.extra),
          extraNote: String(adj.note || "").trim(),
          isLandlord: false
        };
        roomPeople.push(person);
        people.push(person);
        nameCount.set(tName.toLowerCase(), (nameCount.get(tName.toLowerCase()) || 0) + 1);
      });

      const vacant = roomPeople.length === 0;
      const vacantPolicy = r.vacantPolicy === "landlord" ? "landlord" : "shared";

      // Room AC split inside the room, weighted by days stayed.
      const acShares = splitByWeight(roomCost, roomPeople, p => p.weight);
      roomPeople.forEach(p => { p.roomAc = acShares.get(p) || 0; });
      if (!vacant && usage.kwh > 0 && roomPeople.every(p => p.weight === 0)) {
        warn("warn", `${name}: everyone is marked as 0 days stayed but the meter shows ${usage.kwh.toFixed(0)} kWh, so the AC cost is split equally.`);
      }

      if (vacant && usage.kwh > 0) {
        warn("info", vacantPolicy === "landlord"
          ? `${name} has no tenant: its AC cost (RM ${roomCost.toFixed(2)}) is billed to the Landlord.`
          : `${name} has no tenant: its AC cost (RM ${roomCost.toFixed(2)}) is shared by everyone with shared usage.`);
      }

      roomCalculations.push({
        id: r.id,
        name,
        prevMeter: usage.prev,
        currMeter: usage.curr,
        meterReplaced: !!r.meterReplaced,
        oldMeterFinal: usage.oldFinal,
        newMeterStart: usage.newStart,
        oldSegment: usage.oldSegment,
        newSegment: usage.newSegment,
        kwh: usage.kwh,
        roomCost,
        vacant,
        vacantPolicy,
        tenants: roomPeople.map(p => p.tenant),
        tenantCount: roomPeople.length,
        weightedSplit: roomPeople.some(p => p.partial),
        perTenantAc: roomPeople.length > 0 ? roomCost / roomPeople.length : 0
      });
    });

    nameCount.forEach((count, key) => {
      if (count > 1) {
        const display = people.find(p => p.tenant.toLowerCase() === key).tenant;
        warn("warn", `"${display}" appears ${count} times. Give each tenant a unique name so paid status and contact details don't get mixed up.`);
      }
    });

    const totalHeadcount = people.length;
    const totalWeight = people.reduce((sum, p) => sum + p.weight, 0);
    const totalRoomKwh = roomCalculations.reduce((sum, r) => sum + r.kwh, 0);

    if (totalHeadcount === 0) {
      warn("error", "No tenants entered yet. Add at least one tenant name to split the bill.");
    }
    if (totalKwh > 0 && totalRoomKwh > totalKwh) {
      warn("error", `Room sub-meters add up to ${totalRoomKwh.toFixed(0)} kWh, more than the main meter's ${totalKwh.toFixed(0)} kWh, so shared usage is set to 0. Check the room readings and the kWh on your TNB bill.`);
    }

    // 3. Common pool: unmetered usage + vacant rooms shared + balancing of adjustments
    const commonKwh = Math.max(0, totalKwh - totalRoomKwh);
    const commonCost = commonKwh * unitRate;
    const vacantSharedCost = roomCalculations
      .filter(r => r.vacant && r.vacantPolicy === "shared")
      .reduce((sum, r) => sum + r.roomCost, 0);
    const adjustmentsTotal = people.reduce((sum, p) => sum + p.extra, 0);
    const commonPool = commonCost + vacantSharedCost - adjustmentsTotal;

    if (commonPool < 0) {
      warn("info", `Charges entered as adjustments (RM ${adjustmentsTotal.toFixed(2)}) are more than the shared usage cost, so some tenants get a credit on their shared share.`);
    }

    const commonShares = splitByWeight(commonPool, people, p => p.weight);
    people.forEach(p => { p.common = commonShares.get(p) || 0; });

    // 4. Water: split among non-exempt tenants, weighted by days stayed
    let waterPayers = people.filter(p => !p.waterExempt);
    if (waterPayers.length === 0 && people.length > 0) {
      if (waterAmount > 0) warn("warn", "Everyone is exempt from water, so the water bill is split across all tenants anyway.");
      waterPayers = people;
    }
    const waterShares = splitByWeight(waterAmount, waterPayers, p => p.weight);
    people.forEach(p => { p.water = waterShares.get(p) || 0; });

    // 5. Tenant rows (+ Landlord row for vacant rooms billed to the landlord)
    const tenantRows = people.map(p => {
      const roomCalc = roomCalculations.find(r => r.id === p.roomId && r.name === p.room);
      const roomPax = roomCalc ? roomCalc.tenantCount : 1;
      const roomWeight = roomCalc
        ? people.filter(q => q.roomId === p.roomId && q.room === p.room).reduce((sum, q) => sum + q.weight, 0)
        : 0;
      return {
        tenant: p.tenant,
        room: p.room,
        roomPax,
        roomKwhShare: roomCalc ? (roomWeight > 0 ? roomCalc.kwh * p.weight / roomWeight : roomCalc.kwh / Math.max(1, roomPax)) : 0,
        common: p.common,
        roomAc: p.roomAc,
        water: p.water,
        extra: p.extra,
        extraNote: p.extraNote,
        days: p.days,
        partial: p.partial,
        weight: p.weight,
        waterExempt: p.waterExempt,
        isLandlord: false,
        total: p.common + p.roomAc + p.water + p.extra
      };
    });

    const landlordRooms = roomCalculations.filter(r => r.vacant && r.vacantPolicy === "landlord" && r.roomCost > 0);
    if (landlordRooms.length > 0) {
      const landlordAc = landlordRooms.reduce((sum, r) => sum + r.roomCost, 0);
      tenantRows.push({
        tenant: LANDLORD_NAME,
        room: landlordRooms.map(r => r.name).join(", "),
        roomPax: 0,
        roomKwhShare: landlordRooms.reduce((sum, r) => sum + r.kwh, 0),
        common: 0,
        roomAc: landlordAc,
        water: 0,
        extra: 0,
        extraNote: "Vacant room AC",
        days: cycleDays,
        partial: false,
        weight: 0,
        waterExempt: true,
        isLandlord: true,
        total: landlordAc
      });
    }

    tenantRows.forEach(t => {
      if (t.total < 0) warn("warn", `${t.tenant}'s total is negative (RM ${t.total.toFixed(2)}): the house owes them money this month.`);
    });

    // 6. Reconciliation (signed: negative = shortfall)
    const totalCollected = round2(tenantRows.reduce((sum, t) => sum + round2(t.total), 0));
    const actualPayable = round2(electricAmount + waterAmount);
    const nextMonthBalance = round2(totalCollected - actualPayable);

    if (nextMonthBalance < 0) {
      warn("warn", `Collected RM ${totalCollected.toFixed(2)} is RM ${Math.abs(nextMonthBalance).toFixed(2)} short of the bills. "Start next month" adds this shortfall to the next electric bill.`);
    }

    const fullShareCount = totalWeight > 0 ? totalWeight : totalHeadcount;
    const waterWeight = waterPayers.reduce((sum, p) => sum + p.weight, 0);
    const anyPartial = people.some(p => p.partial);
    const anyExempt = people.some(p => p.waterExempt);
    const anyExtra = people.some(p => p.extra !== 0);

    return {
      electricAmount,
      prevBalance,
      totalKwh,
      waterAmount,
      rateMode,
      cycleDays,
      netElectric,
      rawRate,
      unitRate,
      totalRoomKwh,
      commonKwh,
      commonCost,
      vacantSharedCost,
      adjustmentsTotal,
      commonPool,
      totalHeadcount,
      totalWeight,
      // Shares for one person staying the full cycle
      commonCostPerPerson: fullShareCount > 0 ? commonPool / fullShareCount : 0,
      waterCostPerPerson: waterPayers.length > 0 ? waterAmount / (waterWeight > 0 ? waterWeight : waterPayers.length) : 0,
      waterPayerCount: waterPayers.length,
      anyPartial,
      anyExempt,
      anyExtra,
      hasSpecialCases: anyPartial || anyExempt || anyExtra || vacantSharedCost > 0 || landlordRooms.length > 0 || roomCalculations.some(r => r.meterReplaced),
      roomCalculations,
      tenantRows,
      totalCollected,
      actualPayable,
      nextMonthBalance,
      warnings
    };
  }

  global.UtilityEngine = { computeSplit, roomUsage, round2, hasVal, num, emptyAdjust, DEFAULT_CYCLE_DAYS, LANDLORD_NAME };
  if (typeof module !== "undefined" && module.exports) module.exports = global.UtilityEngine;
})(typeof window !== "undefined" ? window : globalThis);
