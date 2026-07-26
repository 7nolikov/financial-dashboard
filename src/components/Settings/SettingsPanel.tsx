import React from 'react';
import { useStore, SafetySavingsRule } from '../../state/store';

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function SettingsPanel() {
  const rules = useStore((s) => s.safetySavings);
  const removeSafetySavings = useStore((s) => s.removeSafetySavings);
  const state = useStore();
  const [label, setLabel] = React.useState('Emergency Fund');
  const [months, setMonths] = React.useState(6);
  const [monthly, setMonthly] = React.useState(3000);
  const [startAge, setStartAge] = React.useState(25);
  const [isAdding, setIsAdding] = React.useState(false);

  const addRule = async () => {
    if (!label.trim() || months <= 0 || monthly <= 0 || startAge < 0 || startAge > 100) return;
    setIsAdding(true);
    try {
      const r: SafetySavingsRule = {
        id: uid('ss'),
        label,
        start: { ageYears: startAge, monthIndex: startAge * 12 },
        monthsCoverage: months,
        monthlyExpenses: monthly,
      };
      useStore.setState({ safetySavings: [...state.safetySavings, r] });
      setLabel('Emergency Fund');
      setMonths(6);
      setMonthly(3000);
      setStartAge(25);
    } finally {
      setIsAdding(false);
    }
  };

  return (
    // The drawer is 576px wide — cards stack in one column; two side-by-side
    // columns here would be ~260px each. Select-all on focus for number inputs.
    <div
      className="h-full flex flex-col"
      onFocusCapture={(e) => {
        const t = e.target;
        if (t instanceof HTMLInputElement && t.type === 'number') t.select();
      }}
    >
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-4 sm:gap-6">
          {/* Safety Savings */}
          <div className="space-y-6">
            <div className="bg-muted/40 rounded-xl p-4 border border-border">
              <h3 className="text-base font-semibold text-foreground mb-1 flex items-center gap-2">
                <span className="text-xl">🛡️</span>
                Safety Savings Rules
              </h3>
              <p className="text-xs text-muted-foreground mb-4">
                Define emergency fund targets for different life stages. The chart will show when
                you have enough savings to cover your expenses.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Rule Name</label>
                  <input
                    className="w-full border border-slate-300 px-3 py-2 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                    placeholder="e.g., Emergency Fund"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Months of Coverage</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    className="w-full border border-slate-300 px-3 py-2 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                    placeholder="6"
                    min="1"
                    max="60"
                    value={months}
                    onChange={(e) => setMonths(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Monthly Expenses (€)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    className="w-full border border-slate-300 px-3 py-2 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                    placeholder="3000"
                    min="0"
                    value={monthly}
                    onChange={(e) => setMonthly(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">Start Age</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    className="w-full border border-slate-300 px-3 py-2 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                    placeholder="25"
                    min="0"
                    max="100"
                    value={startAge}
                    onChange={(e) => setStartAge(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  className={`px-6 py-2 rounded-lg text-sm font-medium transition-all ${
                    isAdding
                      ? 'bg-slate-400 text-white cursor-not-allowed'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
                  }`}
                  disabled={isAdding}
                  onClick={addRule}
                >
                  {isAdding ? 'Adding...' : 'Add Safety Rule'}
                </button>
              </div>
            </div>

            {/* Current Rules */}
            <div className="space-y-3">
              <h4 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
                <span className="text-lg">📋</span>
                Current Safety Rules ({rules.length})
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex justify-between items-center p-4 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-indigo-100 rounded-full flex items-center justify-center">
                        <span className="text-indigo-600 text-sm">🛡️</span>
                      </div>
                      <div>
                        <span className="font-medium text-slate-800">{r.label}</span>
                        <div className="text-sm text-slate-600">
                          {r.monthsCoverage} months × €{r.monthlyExpenses.toLocaleString()}/month =
                          €{(r.monthsCoverage * r.monthlyExpenses).toLocaleString()} target
                        </div>
                        <div className="text-xs text-slate-500">
                          Starts at age {r.start.ageYears}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => removeSafetySavings(r.id)}
                      className="px-3 py-1 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all text-sm font-medium border border-red-200"
                    >
                      Delete
                    </button>
                  </div>
                ))}
                {rules.length === 0 && (
                  <div className="text-center py-8 text-slate-500">
                    <div className="text-4xl mb-2">🛡️</div>
                    <p>No safety savings rules defined</p>
                    <p className="text-sm">Add your first safety rule above</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Investment Settings */}
          <div className="space-y-6">
            <div className="bg-muted/40 rounded-xl p-4 border border-border">
              <h3 className="text-base font-semibold text-foreground mb-1 flex items-center gap-2">
                <span className="text-xl">📈</span>
                Investment Defaults
              </h3>
              <p className="text-xs text-muted-foreground mb-4">
                Set the default expected return rate for new investments. This helps estimate
                long-term growth.
              </p>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-slate-700">
                    Default Expected Annual Return
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      min="0"
                      max="50"
                      className="flex-1 border border-slate-300 px-3 py-2 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                      defaultValue={6.5}
                      placeholder="6.5"
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(50, Number(e.target.value))) / 100;
                        // update all fixed models for demo
                        useStore.setState({
                          investments: state.investments.map((i) => ({
                            ...i,
                            model:
                              i.model.type === 'fixed'
                                ? { type: 'fixed', fixedRate: val }
                                : i.model,
                          })),
                        });
                      }}
                    />
                    <span className="text-sm text-slate-500 font-medium">%</span>
                  </div>
                </div>

                <div className="bg-card rounded-lg p-4 border border-border">
                  <h4 className="font-medium text-slate-800 mb-2">💡 Historical Context</h4>
                  <div className="text-sm text-slate-600 space-y-1">
                    <div>
                      • <strong>Conservative (3-5%):</strong> Bonds, CDs, savings accounts
                    </div>
                    <div>
                      • <strong>Moderate (6-8%):</strong> Balanced funds, index funds
                    </div>
                    <div>
                      • <strong>Aggressive (8-12%):</strong> Stock market, growth funds
                    </div>
                    <div>
                      • <strong>Historical S&P 500:</strong> ~10% annually (with volatility)
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Tips */}
            <div className="bg-muted/40 rounded-xl p-4 border border-border">
              <h3 className="text-base font-semibold text-foreground mb-1 flex items-center gap-2">
                <span className="text-xl">💡</span>
                Quick Tips
              </h3>
              <div className="text-sm text-slate-700 space-y-2">
                <div>
                  • <strong>Emergency Fund:</strong> 3-6 months of expenses
                </div>
                <div>
                  • <strong>Safety Target:</strong> Shows when you have enough savings
                </div>
                <div>
                  • <strong>Investment Returns:</strong> Use conservative estimates for planning
                </div>
                <div>
                  • <strong>Inflation:</strong> Consider real vs nominal returns
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
