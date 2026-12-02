import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Phase 1 — Firestore Security Rules & Blueprint Invariants', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    entities: Record<string, unknown>;
    firestore: Record<string, { schema: { $ref: string } }>;
  };

  it('starts with a global default-deny catch-all rule and uses rules_version 2', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
  });

  it('does not allow unrestricted blanket reads or writes on household collections', () => {
    expect(rulesText).not.toMatch(/allow\s+(read|write)\s*:\s*if\s+true\s*;/);
    expect(rulesText).not.toMatch(/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/);
  });

  it('enforces single-use terminal state locking and expiration on invitationTokens', () => {
    expect(rulesText).toContain("existing().status == 'active'");
    expect(rulesText).toContain('existing().expiresAt > request.time');
    expect(rulesText).toContain("incoming().status == 'used'");
    expect(rulesText).toContain("getAfter(/databases/$(database)/documents/invitationTokens/$(incoming().inviteTokenId)).data.status == 'used'");
  });

  it('prevents arbitrary household membership creation without owner creation or active token redemption', () => {
    expect(rulesText).toContain('isHouseholdMember(householdId)');
    expect(rulesText).toContain('!exists(/databases/$(database)/documents/households/$(householdId))');
    expect(rulesText).toContain("get(/databases/$(database)/documents/invitationTokens/$(incoming().inviteTokenId)).data.householdId == householdId");
  });

  it('keeps firebase-blueprint.json aligned with all Firestore paths in rules', () => {
    expect(Object.keys(blueprint.firestore)).toEqual(
      expect.arrayContaining([
        '/users/{uid}',
        '/households/{householdId}',
        '/households/{householdId}/members/{memberUid}',
        '/households/{householdId}/inventoryItems/{itemId}',
        '/households/{householdId}/recipes/{recipeId}',
        '/households/{householdId}/cookingTransactions/{transactionId}',
        '/households/{householdId}/shoppingItems/{itemId}',
        '/households/{householdId}/purchaseTransactions/{transactionId}',
        '/households/{householdId}/mealPlans/{slotId}',
        '/invitationTokens/{tokenId}',
      ])
    );
  });

  it('scopes inventoryItems to household members and rejects negative quantities', () => {
    expect(rulesText).toContain('match /inventoryItems/{itemId}');
    expect(rulesText).toContain('isValidInventoryItem(incoming(), householdId, itemId)');
    expect(rulesText).toContain('data.quantity >= 0');
    expect(rulesText).toContain('resource.data.householdId == householdId');
  });

  it('scopes recipes to household members and enforces idempotent immutable cookingTransactions', () => {
    expect(rulesText).toContain('match /recipes/{recipeId}');
    expect(rulesText).toContain('isValidRecipe(incoming(), householdId, recipeId)');
    expect(rulesText).toContain('match /cookingTransactions/{transactionId}');
    expect(rulesText).toContain(
      '!exists(/databases/$(database)/documents/households/$(householdId)/cookingTransactions/$(transactionId))'
    );
    expect(rulesText).toContain('isValidCookingTransaction(incoming(), householdId, transactionId)');
    expect(rulesText).toContain('allow update, delete: if false;');
  });

  it('scopes shoppingItems to household members and enforces atomic idempotent purchaseTransactions', () => {
    expect(rulesText).toContain('match /shoppingItems/{itemId}');
    expect(rulesText).toContain('isValidShoppingItem(incoming(), householdId, itemId)');
    expect(rulesText).toContain('match /purchaseTransactions/{transactionId}');
    expect(rulesText).toContain(
      '!exists(/databases/$(database)/documents/households/$(householdId)/purchaseTransactions/$(transactionId))'
    );
    expect(rulesText).toContain(
      'isValidPurchaseTransaction(incoming(), householdId, transactionId)'
    );
    expect(rulesText).toContain(
      'existsAfter(/databases/$(database)/documents/households/$(householdId)/inventoryItems/$(incoming().inventoryItemId))'
    );
  });

  it('requires atomic cleanup or ownership transfer when an owner logs out or switches households', () => {
    expect(rulesText).toContain('existing().memberCount == 1');
    expect(rulesText).toContain('!existsAfter(/databases/$(database)/documents/households/$(householdId)/members/$(request.auth.uid))');
    expect(rulesText).toContain("getAfter(/databases/$(database)/documents/households/$(householdId)/members/$(incoming().ownerUid)).data.role == 'owner'");
    expect(rulesText).toContain('getAfter(/databases/$(database)/documents/households/$(householdId)).data.ownerUid == memberUid');
  });

  it('allows and type-checks optional isMultiUse boolean field across inventory, recipes, and shopping items', () => {
    expect(rulesText).toContain('data.isMultiUse is bool');
    expect(JSON.stringify(blueprint)).toContain('"isMultiUse"');
  });

  it('scopes mealPlans to household members and validates cookingTransaction references', () => {
    expect(rulesText).toContain('match /mealPlans/{slotId}');
    expect(rulesText).toContain('isValidMealPlanSlot(incoming(), householdId, slotId)');
    expect(rulesText).toContain(
      'exists(/databases/$(database)/documents/households/$(householdId)/cookingTransactions/$(incoming().cookingTransactionId))'
    );
    expect(blueprint.entities).toHaveProperty('MealPlanSlot');
  });
});
