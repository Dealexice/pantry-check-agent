import { ConnectorConfig, DataConnect, QueryRef, QueryPromise, ExecuteQueryOptions, MutationRef, MutationPromise, DataConnectSettings } from 'firebase/data-connect';

export const connectorConfig: ConnectorConfig;
export const dataConnectSettings: DataConnectSettings;

export type TimestampString = string;
export type UUIDString = string;
export type Int64String = string;
export type DateString = string;




export interface CreateInventoryItemData {
  inventoryItem_insert: InventoryItem_Key;
}

export interface CreateInventoryItemVariables {
  name: string;
  quantity: number;
  category: string;
  expirationDate: DateString;
}

export interface CreateRecipeData {
  recipe_insert: Recipe_Key;
}

export interface CreateRecipeVariables {
  title: string;
  instructions: string;
  nutritionalSummary: string;
  ingredientsUsed: string;
}

export interface GetInventoryStatusData {
  inventoryItems: ({
    name: string;
    quantity: number;
    expirationDate: DateString;
  })[];
}

export interface IngestionEvent_Key {
  id: UUIDString;
  __typename?: 'IngestionEvent_Key';
}

export interface InventoryItem_Key {
  id: UUIDString;
  __typename?: 'InventoryItem_Key';
}

export interface ListUserRecipesData {
  recipes: ({
    title: string;
    instructions: string;
    prepTime?: number | null;
  })[];
}

export interface Recipe_Key {
  id: UUIDString;
  __typename?: 'Recipe_Key';
}

export interface ShoppingList_Key {
  id: UUIDString;
  __typename?: 'ShoppingList_Key';
}

export interface User_Key {
  id: UUIDString;
  __typename?: 'User_Key';
}

interface CreateInventoryItemRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateInventoryItemVariables): MutationRef<CreateInventoryItemData, CreateInventoryItemVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateInventoryItemVariables): MutationRef<CreateInventoryItemData, CreateInventoryItemVariables>;
  operationName: string;
}
export const createInventoryItemRef: CreateInventoryItemRef;

export function createInventoryItem(vars: CreateInventoryItemVariables): MutationPromise<CreateInventoryItemData, CreateInventoryItemVariables>;
export function createInventoryItem(dc: DataConnect, vars: CreateInventoryItemVariables): MutationPromise<CreateInventoryItemData, CreateInventoryItemVariables>;

interface CreateRecipeRef {
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateRecipeVariables): MutationRef<CreateRecipeData, CreateRecipeVariables>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect, vars: CreateRecipeVariables): MutationRef<CreateRecipeData, CreateRecipeVariables>;
  operationName: string;
}
export const createRecipeRef: CreateRecipeRef;

export function createRecipe(vars: CreateRecipeVariables): MutationPromise<CreateRecipeData, CreateRecipeVariables>;
export function createRecipe(dc: DataConnect, vars: CreateRecipeVariables): MutationPromise<CreateRecipeData, CreateRecipeVariables>;

interface ListUserRecipesRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListUserRecipesData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<ListUserRecipesData, undefined>;
  operationName: string;
}
export const listUserRecipesRef: ListUserRecipesRef;

export function listUserRecipes(options?: ExecuteQueryOptions): QueryPromise<ListUserRecipesData, undefined>;
export function listUserRecipes(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListUserRecipesData, undefined>;

interface GetInventoryStatusRef {
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetInventoryStatusData, undefined>;
  /* Allow users to pass in custom DataConnect instances */
  (dc: DataConnect): QueryRef<GetInventoryStatusData, undefined>;
  operationName: string;
}
export const getInventoryStatusRef: GetInventoryStatusRef;

export function getInventoryStatus(options?: ExecuteQueryOptions): QueryPromise<GetInventoryStatusData, undefined>;
export function getInventoryStatus(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetInventoryStatusData, undefined>;

