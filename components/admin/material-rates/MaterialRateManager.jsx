"use client";
import { useCallback, useEffect, useState } from "react";
import { Coins, History, Info, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { extractKarat } from "@/lib/jewellery/rate-calculator";
const formatNpr = (v) => Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const localTime = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kathmandu" });

/** The live FENEGOSIDA rate under the base-rate field, with a button to put it back after editing. */
function MarketHint({ quote, error, unit, current, onUse }) {
    if (error && !quote) return <p className="mt-1 text-xs text-amber-700">{error}</p>;
    if (!quote) return null;
    if (!quote.available) return <p className="mt-1 text-xs text-gray-500">{quote.reason}</p>;
    const inUse = current?.basePurityId === quote.purityId && Number(current?.baseRate) === quote.rate;
    const change = quote.previousRate ? quote.rate - quote.previousRate : null;
    return (<p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
      <span>
        FENEGOSIDA {quote.publishedDate}: NPR {formatNpr(quote.rate)} / {unit.toLowerCase()} ({quote.purityName})
        {change !== null && change !== 0 && <span className={change > 0 ? "text-emerald-700" : "text-rose-700"}> {change > 0 ? "+" : "−"}{formatNpr(Math.abs(change))} vs previous</span>}
        {" "}&middot; {localTime(quote.publishedAt)}
      </span>
      {!inUse && <button type="button" onClick={() => onUse(quote)} className="font-medium text-gray-900 underline underline-offset-2 hover:text-gray-700">Use this rate</button>}
    </p>);
}

export function MaterialRateManager() {
    const [materialSummaries, setMaterialSummaries] = useState([]);
    const [inputStates, setInputStates] = useState({});
    const [historyRecords, setHistoryRecords] = useState([]);
    const [activeTab, setActiveTab] = useState("today");
    const [loading, setLoading] = useState(true);
    const [savingMaterialId, setSavingMaterialId] = useState(null);
    const [message, setMessage] = useState(null);
    // Live FENEGOSIDA rates: { items: [{ materialId, available, rate, purityId, ... }], error? }
    const [market, setMarket] = useState(null);
    const [applyingMarket, setApplyingMarket] = useState(false);
    const todayStr = new Date().toISOString().split("T")[0];
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + 30);
    const maxDateStr = maxDate.toISOString().split("T")[0];
    // Fetching is kept free of state updates so the effect below only sets state in callbacks.
    const fetchRates = useCallback(async () => {
        const [todayRes, historyRes] = await Promise.all([
            fetch("/api/admin/material-rates", { cache: "no-store" }),
            fetch("/api/admin/material-rates?history=true", { cache: "no-store" }),
        ]);
        const todayJson = await todayRes.json();
        const historyJson = await historyRes.json();
        // The live rate is only a suggestion: if FENEGOSIDA is unreachable the page still works.
        const marketJson = await fetch("/api/admin/material-rates/market", { cache: "no-store" })
            .then((r) => r.json())
            .catch(() => null);
        return { summaries: todayJson.data ?? [], history: historyJson.data ?? [], market: marketJson?.data ?? null };
    }, []);
    const applyRates = useCallback(({ summaries, history, market: live }) => {
        setMaterialSummaries(summaries);
        setHistoryRecords(history);
        setMarket(live);
        const initialInputs = {};
        for (const mat of summaries) {
            const basePurity = mat.purities.find((p) => p.code.toUpperCase() === "24K" || p.name.includes("24K")) ||
                mat.purities.find((p) => p.code.includes("999")) ||
                mat.purities[0];
            // A rate saved for today wins; otherwise start from the live market rate, which stays editable.
            const savedToday = mat.baseRateRecord && String(mat.baseRateRecord.rateDate).slice(0, 10) === todayStr;
            const quote = live?.items?.find((q) => q.materialId === mat.materialId && q.available);
            const useQuote = !savedToday && quote;
            initialInputs[mat.materialId] = {
                basePurityId: useQuote ? quote.purityId : mat.baseRateRecord?.purityId || basePurity?.id || "",
                baseRate: useQuote ? String(quote.rate) : mat.baseRateRecord?.rate ? String(mat.baseRateRecord.rate) : "",
                rateDate: todayStr,
                notes: useQuote ? "FENEGOSIDA rate" : mat.baseRateRecord?.notes || "",
            };
        }
        setInputStates(initialInputs);
    }, [todayStr]);
    useEffect(() => {
        let active = true;
        fetchRates()
            .then((data) => active && applyRates(data))
            .catch((error) => console.error("Failed to load material rates", error))
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
        };
    }, [fetchRates, applyRates]);
    async function loadData() {
        setLoading(true);
        try {
            applyRates(await fetchRates());
        }
        catch (error) {
            console.error("Failed to load material rates", error);
        }
        finally {
            setLoading(false);
        }
    }
    function handleInputChange(materialId, field, value) {
        setInputStates((prev) => ({
            ...prev,
            [materialId]: {
                ...prev[materialId],
                [field]: value,
            },
        }));
    }
    function calculatePreviewDerivedRate(material, targetPurity) {
        const input = inputStates[material.materialId];
        if (!input || !input.baseRate || isNaN(parseFloat(input.baseRate))) {
            return null;
        }
        const baseRate = parseFloat(input.baseRate);
        const basePurity = material.purities.find((p) => p.id === input.basePurityId);
        if (!basePurity)
            return baseRate;
        if (basePurity.id === targetPurity.id)
            return baseRate;
        const baseKarat = extractKarat(basePurity.code) || extractKarat(basePurity.name);
        const targetKarat = extractKarat(targetPurity.code) || extractKarat(targetPurity.name);
        if (baseKarat && targetKarat && baseKarat > 0) {
            return Math.round((baseRate / baseKarat) * targetKarat * 10000) / 10000;
        }
        if (basePurity.fineness &&
            targetPurity.fineness &&
            basePurity.fineness > 0) {
            return (Math.round(baseRate * (targetPurity.fineness / basePurity.fineness) * 10000) / 10000);
        }
        return baseRate;
    }
    function applyMarketQuote(materialId, quote) {
        setInputStates((prev) => ({
            ...prev,
            [materialId]: { ...prev[materialId], basePurityId: quote.purityId, baseRate: String(quote.rate), notes: "FENEGOSIDA rate" },
        }));
    }
    async function applyMarketNow() {
        setApplyingMarket(true);
        setMessage(null);
        try {
            const response = await fetch("/api/admin/material-rates/market", { method: "POST" });
            const json = await response.json();
            if (!response.ok) throw new Error(json.message || "Could not update from FENEGOSIDA");
            const notes = (json.data?.results ?? []).filter((r) => r.status === "held" || r.status === "kept");
            const extra = notes.map((r) => `${r.material}: ${r.reason}`).join(" ");
            setMessage({ type: "success", text: [json.message, extra].filter(Boolean).join(" ") });
            await loadData();
        }
        catch (error) {
            setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not update from FENEGOSIDA" });
        }
        finally {
            setApplyingMarket(false);
        }
    }
    async function saveBaseRate(materialId) {
        const input = inputStates[materialId];
        if (!input)
            return;
        if (!input.basePurityId) {
            setMessage({ type: "error", text: "Please select a Base Purity" });
            return;
        }
        const rateNum = parseFloat(input.baseRate);
        if (isNaN(rateNum) || rateNum <= 0) {
            setMessage({
                type: "error",
                text: "Please enter a valid positive base rate",
            });
            return;
        }
        setSavingMaterialId(materialId);
        setMessage(null);
        try {
            const response = await fetch("/api/admin/material-rates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    materialId,
                    purityId: input.basePurityId,
                    rate: rateNum,
                    rateDate: input.rateDate,
                    notes: input.notes,
                }),
            });
            const json = await response.json();
            if (!response.ok) {
                throw new Error(json.message || "Failed to save material rate");
            }
            setMessage({
                type: "success",
                text: json.message || "Base rate saved successfully!",
            });
            await loadData();
        }
        catch (error) {
            setMessage({
                type: "error",
                text: error instanceof Error ? error.message : "Failed to save rate",
            });
        }
        finally {
            setSavingMaterialId(null);
        }
    }
    if (loading) {
        return (<p className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 shadow-soft">
        Loading material rates…
      </p>);
    }
    return (<div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button type="button" variant={activeTab === "today" ? "admin" : "adminOutline"} size="sm" onClick={() => setActiveTab("today")}>
            <Coins className="h-4 w-4"/>
            Today&apos;s base rates
          </Button>
          <Button type="button" variant={activeTab === "history" ? "admin" : "adminOutline"} size="sm" onClick={() => setActiveTab("history")}>
            <History className="h-4 w-4"/>
            Rate history ({historyRecords.length})
          </Button>
        </div>
        <Button type="button" variant="adminOutline" size="sm" isLoading={applyingMarket} onClick={applyMarketNow} title="Save the FENEGOSIDA gold and silver rates for today now. Rates you entered by hand today are kept.">
          <RefreshCw className="h-4 w-4"/>
          Update from FENEGOSIDA
        </Button>
      </div>

      {/* Precious metals rate notice */}
      <div className="rounded-xl border border-amber-200/60 bg-amber-50/50 p-4 text-xs text-amber-900 flex items-start gap-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden/>
        <div className="space-y-1">
          <p className="font-semibold text-amber-900">
            Daily rates apply to gold and silver only
          </p>
          <p className="text-amber-800/90 leading-relaxed">
            Market rates are configured exclusively for precious metals (Gold, Silver). Non-precious materials (Diamonds, Pearls, Rubies, Gemstones) do not require daily market rates because their gross price and discount percentage are configured directly during product creation.
          </p>
        </div>
      </div>

      {/* Message notification */}
      {message && (<div className={`rounded-xl p-4 text-sm font-medium border ${message.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-rose-50 text-rose-800 border-rose-200"}`}>
          {message.text}
        </div>)}

      {/* Today's Base Rates Tab */}
      {activeTab === "today" && (<div className="space-y-6">
          {materialSummaries.length === 0 ? (<p className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 shadow-soft">
              No precious metals configured. Rates are only managed for precious metals (Gold, Silver).
            </p>) : (materialSummaries.map((mat) => {
                const input = inputStates[mat.materialId] || {
                    basePurityId: "",
                    baseRate: "",
                    rateDate: todayStr,
                    notes: "",
                };
                const isSaving = savingMaterialId === mat.materialId;
                return (<div key={mat.materialId} className="rounded-xl border border-gray-200 bg-white p-6 shadow-soft space-y-5">
                  {/* Material Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <h2 className="text-lg font-semibold text-gray-900">
                          {mat.materialName}
                        </h2>
                        <span className="rounded-md bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
                          {mat.type.replace("_", " ")}
                        </span>
                        <span className="text-xs text-gray-500">
                          Unit: per {mat.unit.toLowerCase()}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        Code: {mat.materialCode} | Purities:{" "}
                        {mat.purities.length} configured
                      </p>
                    </div>

                    {mat.baseRateRecord && (<div className="text-right">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 border border-emerald-200">
                                                    Active base: {mat.baseRateRecord.purity.name} = NPR{" "}
                          {mat.baseRateRecord.rate.toLocaleString()} /{" "}
                          {mat.unit.toLowerCase()}
                        </span>
                        <p className="text-[11px] text-gray-400 mt-1">
                          Date:{" "}
                          {new Date(mat.baseRateRecord.rateDate).toLocaleDateString()}
                        </p>
                      </div>)}
                  </div>

                  {/* Input controls */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 items-start bg-gray-50/70 p-4 rounded-xl border border-gray-100">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Base purity *
                      </label>
                      <select value={input.basePurityId} onChange={(e) => handleInputChange(mat.materialId, "basePurityId", e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100">
                        {mat.purities.map((p) => (<option key={p.id} value={p.id}>
                            {p.name} ({p.code})
                          </option>))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Daily base rate (NPR) *
                      </label>
                      <input type="number" min="0" step="0.01" value={input.baseRate} onChange={(e) => handleInputChange(mat.materialId, "baseRate", e.target.value)} placeholder="e.g. 24000" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/>
                      <MarketHint quote={market?.items?.find((q) => q.materialId === mat.materialId)} error={market?.error} unit={mat.unit} current={input} onUse={(q) => applyMarketQuote(mat.materialId, q)}/>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Effective date
                      </label>
                      <div className="relative">
                        <input type="date" min={todayStr} max={maxDateStr} value={input.rateDate} onChange={(e) => handleInputChange(mat.materialId, "rateDate", e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Notes (optional)
                      </label>
                      <input type="text" value={input.notes} onChange={(e) => handleInputChange(mat.materialId, "notes", e.target.value)} placeholder="Market rate note" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100"/>
                    </div>

                    {/* Spacer matches the field labels so the button lines up with the inputs. */}
                    <div className="sm:pt-5">
                      <Button type="button" variant="admin" size="sm" isLoading={isSaving} onClick={() => saveBaseRate(mat.materialId)} className="w-full">
                        <Save className="h-4 w-4"/>
                        Save base rate
                      </Button>
                    </div>
                  </div>

                  {/* Derived Purity Table */}
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 mb-2">
                      Auto-derived purity rates
                    </h3>
                    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-soft">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500">
                          <tr>
                            <th className="px-4 py-3">Purity / grade</th>
                            <th className="px-4 py-3">Code</th>
                            <th className="px-4 py-3">Fineness</th>
                            <th className="px-4 py-3">Rate type</th>
                            <th className="px-4 py-3 text-right">
                              Calculated Rate (NPR / {mat.unit.toLowerCase()})
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {mat.purities.map((purity) => {
                        const isBase = input.basePurityId === purity.id;
                        const previewRate = calculatePreviewDerivedRate(mat, purity);
                        return (<tr key={purity.id} className={isBase
                                ? "bg-amber-50/40 font-medium"
                                : "hover:bg-gray-50/50"}>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium text-gray-900">
                                      {purity.name}
                                    </span>
                                    {isBase && (<span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                                        BASE PURITY
                                      </span>)}
                                  </div>
                                </td>
                                <td className="px-4 py-3 font-mono text-xs text-gray-500">
                                  {purity.code}
                                </td>
                                <td className="px-4 py-3 text-xs text-gray-500">
                                  {purity.fineness !== null
                                ? purity.fineness
                                : "—"}
                                </td>
                                <td className="px-4 py-3 text-xs">
                                  {isBase ? (<span className="text-amber-700 font-medium">
                                      User base rate
                                    </span>) : (<span className="text-emerald-700 font-medium">
                                      Derived automatically
                                    </span>)}
                                </td>
                                <td className="px-4 py-3 text-right font-semibold text-gray-900">
                                  {previewRate !== null ? (<span>
                                      NPR {previewRate.toLocaleString("en-NP")}
                                    </span>) : (<span className="text-gray-400 font-normal italic">
                                      Enter base rate
                                    </span>)}
                                </td>
                              </tr>);
                    })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>);
            }))}
        </div>)}

      {/* Rate History Tab */}
      {activeTab === "history" && (<div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-soft">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Purity / grade</th>
                  <th className="px-4 py-3 text-right">Base rate</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3">Record type</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {historyRecords.length === 0 ? (<tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                      No rate history recorded yet.
                    </td>
                  </tr>) : (historyRecords.map((r) => (<tr key={r.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3.5 font-medium text-gray-900 whitespace-nowrap">
                        {new Date(r.rateDate).toLocaleDateString("en-NP")}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-gray-900">
                        {r.material.name}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-gray-900 font-medium">
                            {r.purity.name}
                          </span>
                          {r.isBaseRate && (<span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              BASE
                            </span>)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-gray-900">
                        NPR {r.rate.toLocaleString("en-NP")}
                      </td>
                      <td className="px-4 py-3.5 text-gray-500">
                        Per {r.unit.toLowerCase()}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-gray-500">
                        {r.isBaseRate ? "Daily base rate" : "Purity specific"}
                      </td>
                      <td className="px-4 py-3.5 text-gray-500">
                        {r.notes || "—"}
                      </td>
                    </tr>)))}
              </tbody>
            </table>
          </div>
        </div>)}
    </div>);
}
