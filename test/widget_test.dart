import 'package:cashledger/budget/model/budget_item_model.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('BudgetItem calculations', () {
    test('derives totals, utilization, remaining balance, and variance', () {
      final item = BudgetItem(
        id: 'item-1',
        budgetId: 'budget-1',
        accountId: 'account-1',
        budgetedAmount: 1000,
        previousActual: 750,
        actualIncome: 250,
        actualExpense: 600,
      );

      expect(item.actualAmount, 850);
      expect(item.utilizationPercent, 60);
      expect(item.remainingBalance, 400);
      expect(item.variance, -400);
    });

    test('leaves actual-based values unset when actuals are unavailable', () {
      final item = BudgetItem(
        id: 'item-2',
        budgetId: 'budget-1',
        accountId: 'account-2',
        budgetedAmount: 0,
        previousActual: 0,
      );

      expect(item.actualAmount, isNull);
      expect(item.utilizationPercent, isNull);
      expect(item.remainingBalance, isNull);
      expect(item.variance, isNull);
    });
  });
}
