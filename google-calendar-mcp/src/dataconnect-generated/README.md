# Generated TypeScript README
This README will guide you through the process of using the generated JavaScript SDK package for the connector `example`. It will also provide examples on how to use your generated SDK to call your Data Connect queries and mutations.

***NOTE:** This README is generated alongside the generated SDK. If you make changes to this file, they will be overwritten when the SDK is regenerated.*

# Table of Contents
- [**Overview**](#generated-javascript-readme)
- [**Accessing the connector**](#accessing-the-connector)
  - [*Connecting to the local Emulator*](#connecting-to-the-local-emulator)
- [**Queries**](#queries)
  - [*ListUserRecipes*](#listuserrecipes)
  - [*GetInventoryStatus*](#getinventorystatus)
- [**Mutations**](#mutations)
  - [*CreateInventoryItem*](#createinventoryitem)
  - [*CreateRecipe*](#createrecipe)

# Accessing the connector
A connector is a collection of Queries and Mutations. One SDK is generated for each connector - this SDK is generated for the connector `example`. You can find more information about connectors in the [Data Connect documentation](https://firebase.google.com/docs/data-connect#how-does).

You can use this generated SDK by importing from the package `@dataconnect/generated` as shown below. Both CommonJS and ESM imports are supported.

You can also follow the instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#set-client).

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
```

## Connecting to the local Emulator
By default, the connector will connect to the production service.

To connect to the emulator, you can use the following code.
You can also follow the emulator instructions from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#instrument-clients).

```typescript
import { connectDataConnectEmulator, getDataConnect } from 'firebase/data-connect';
import { connectorConfig } from '@dataconnect/generated';

const dataConnect = getDataConnect(connectorConfig);
connectDataConnectEmulator(dataConnect, 'localhost', 9399);
```

After it's initialized, you can call your Data Connect [queries](#queries) and [mutations](#mutations) from your generated SDK.

# Queries

There are two ways to execute a Data Connect Query using the generated Web SDK:
- Using a Query Reference function, which returns a `QueryRef`
  - The `QueryRef` can be used as an argument to `executeQuery()`, which will execute the Query and return a `QueryPromise`
- Using an action shortcut function, which returns a `QueryPromise`
  - Calling the action shortcut function will execute the Query and return a `QueryPromise`

The following is true for both the action shortcut function and the `QueryRef` function:
- The `QueryPromise` returned will resolve to the result of the Query once it has finished executing
- If the Query accepts arguments, both the action shortcut function and the `QueryRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Query
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each query. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-queries).

## ListUserRecipes
You can execute the `ListUserRecipes` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
listUserRecipes(options?: ExecuteQueryOptions): QueryPromise<ListUserRecipesData, undefined>;

interface ListUserRecipesRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<ListUserRecipesData, undefined>;
}
export const listUserRecipesRef: ListUserRecipesRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
listUserRecipes(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<ListUserRecipesData, undefined>;

interface ListUserRecipesRef {
  ...
  (dc: DataConnect): QueryRef<ListUserRecipesData, undefined>;
}
export const listUserRecipesRef: ListUserRecipesRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the listUserRecipesRef:
```typescript
const name = listUserRecipesRef.operationName;
console.log(name);
```

### Variables
The `ListUserRecipes` query has no variables.
### Return Type
Recall that executing the `ListUserRecipes` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `ListUserRecipesData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface ListUserRecipesData {
  recipes: ({
    title: string;
    instructions: string;
    prepTime?: number | null;
  })[];
}
```
### Using `ListUserRecipes`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, listUserRecipes } from '@dataconnect/generated';


// Call the `listUserRecipes()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await listUserRecipes();

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await listUserRecipes(dataConnect);

console.log(data.recipes);

// Or, you can use the `Promise` API.
listUserRecipes().then((response) => {
  const data = response.data;
  console.log(data.recipes);
});
```

### Using `ListUserRecipes`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, listUserRecipesRef } from '@dataconnect/generated';


// Call the `listUserRecipesRef()` function to get a reference to the query.
const ref = listUserRecipesRef();

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = listUserRecipesRef(dataConnect);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.recipes);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.recipes);
});
```

## GetInventoryStatus
You can execute the `GetInventoryStatus` query using the following action shortcut function, or by calling `executeQuery()` after calling the following `QueryRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
getInventoryStatus(options?: ExecuteQueryOptions): QueryPromise<GetInventoryStatusData, undefined>;

interface GetInventoryStatusRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (): QueryRef<GetInventoryStatusData, undefined>;
}
export const getInventoryStatusRef: GetInventoryStatusRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `QueryRef` function.
```typescript
getInventoryStatus(dc: DataConnect, options?: ExecuteQueryOptions): QueryPromise<GetInventoryStatusData, undefined>;

interface GetInventoryStatusRef {
  ...
  (dc: DataConnect): QueryRef<GetInventoryStatusData, undefined>;
}
export const getInventoryStatusRef: GetInventoryStatusRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the getInventoryStatusRef:
```typescript
const name = getInventoryStatusRef.operationName;
console.log(name);
```

### Variables
The `GetInventoryStatus` query has no variables.
### Return Type
Recall that executing the `GetInventoryStatus` query returns a `QueryPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `GetInventoryStatusData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface GetInventoryStatusData {
  inventoryItems: ({
    name: string;
    quantity: number;
    expirationDate: DateString;
  })[];
}
```
### Using `GetInventoryStatus`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, getInventoryStatus } from '@dataconnect/generated';


// Call the `getInventoryStatus()` function to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await getInventoryStatus();

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await getInventoryStatus(dataConnect);

console.log(data.inventoryItems);

// Or, you can use the `Promise` API.
getInventoryStatus().then((response) => {
  const data = response.data;
  console.log(data.inventoryItems);
});
```

### Using `GetInventoryStatus`'s `QueryRef` function

```typescript
import { getDataConnect, executeQuery } from 'firebase/data-connect';
import { connectorConfig, getInventoryStatusRef } from '@dataconnect/generated';


// Call the `getInventoryStatusRef()` function to get a reference to the query.
const ref = getInventoryStatusRef();

// You can also pass in a `DataConnect` instance to the `QueryRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = getInventoryStatusRef(dataConnect);

// Call `executeQuery()` on the reference to execute the query.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeQuery(ref);

console.log(data.inventoryItems);

// Or, you can use the `Promise` API.
executeQuery(ref).then((response) => {
  const data = response.data;
  console.log(data.inventoryItems);
});
```

# Mutations

There are two ways to execute a Data Connect Mutation using the generated Web SDK:
- Using a Mutation Reference function, which returns a `MutationRef`
  - The `MutationRef` can be used as an argument to `executeMutation()`, which will execute the Mutation and return a `MutationPromise`
- Using an action shortcut function, which returns a `MutationPromise`
  - Calling the action shortcut function will execute the Mutation and return a `MutationPromise`

The following is true for both the action shortcut function and the `MutationRef` function:
- The `MutationPromise` returned will resolve to the result of the Mutation once it has finished executing
- If the Mutation accepts arguments, both the action shortcut function and the `MutationRef` function accept a single argument: an object that contains all the required variables (and the optional variables) for the Mutation
- Both functions can be called with or without passing in a `DataConnect` instance as an argument. If no `DataConnect` argument is passed in, then the generated SDK will call `getDataConnect(connectorConfig)` behind the scenes for you.

Below are examples of how to use the `example` connector's generated functions to execute each mutation. You can also follow the examples from the [Data Connect documentation](https://firebase.google.com/docs/data-connect/web-sdk#using-mutations).

## CreateInventoryItem
You can execute the `CreateInventoryItem` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createInventoryItem(vars: CreateInventoryItemVariables): MutationPromise<CreateInventoryItemData, CreateInventoryItemVariables>;

interface CreateInventoryItemRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateInventoryItemVariables): MutationRef<CreateInventoryItemData, CreateInventoryItemVariables>;
}
export const createInventoryItemRef: CreateInventoryItemRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createInventoryItem(dc: DataConnect, vars: CreateInventoryItemVariables): MutationPromise<CreateInventoryItemData, CreateInventoryItemVariables>;

interface CreateInventoryItemRef {
  ...
  (dc: DataConnect, vars: CreateInventoryItemVariables): MutationRef<CreateInventoryItemData, CreateInventoryItemVariables>;
}
export const createInventoryItemRef: CreateInventoryItemRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createInventoryItemRef:
```typescript
const name = createInventoryItemRef.operationName;
console.log(name);
```

### Variables
The `CreateInventoryItem` mutation requires an argument of type `CreateInventoryItemVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateInventoryItemVariables {
  name: string;
  quantity: number;
  category: string;
  expirationDate: DateString;
}
```
### Return Type
Recall that executing the `CreateInventoryItem` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateInventoryItemData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateInventoryItemData {
  inventoryItem_insert: InventoryItem_Key;
}
```
### Using `CreateInventoryItem`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createInventoryItem, CreateInventoryItemVariables } from '@dataconnect/generated';

// The `CreateInventoryItem` mutation requires an argument of type `CreateInventoryItemVariables`:
const createInventoryItemVars: CreateInventoryItemVariables = {
  name: ..., 
  quantity: ..., 
  category: ..., 
  expirationDate: ..., 
};

// Call the `createInventoryItem()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createInventoryItem(createInventoryItemVars);
// Variables can be defined inline as well.
const { data } = await createInventoryItem({ name: ..., quantity: ..., category: ..., expirationDate: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createInventoryItem(dataConnect, createInventoryItemVars);

console.log(data.inventoryItem_insert);

// Or, you can use the `Promise` API.
createInventoryItem(createInventoryItemVars).then((response) => {
  const data = response.data;
  console.log(data.inventoryItem_insert);
});
```

### Using `CreateInventoryItem`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createInventoryItemRef, CreateInventoryItemVariables } from '@dataconnect/generated';

// The `CreateInventoryItem` mutation requires an argument of type `CreateInventoryItemVariables`:
const createInventoryItemVars: CreateInventoryItemVariables = {
  name: ..., 
  quantity: ..., 
  category: ..., 
  expirationDate: ..., 
};

// Call the `createInventoryItemRef()` function to get a reference to the mutation.
const ref = createInventoryItemRef(createInventoryItemVars);
// Variables can be defined inline as well.
const ref = createInventoryItemRef({ name: ..., quantity: ..., category: ..., expirationDate: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createInventoryItemRef(dataConnect, createInventoryItemVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.inventoryItem_insert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.inventoryItem_insert);
});
```

## CreateRecipe
You can execute the `CreateRecipe` mutation using the following action shortcut function, or by calling `executeMutation()` after calling the following `MutationRef` function, both of which are defined in [dataconnect-generated/index.d.ts](./index.d.ts):
```typescript
createRecipe(vars: CreateRecipeVariables): MutationPromise<CreateRecipeData, CreateRecipeVariables>;

interface CreateRecipeRef {
  ...
  /* Allow users to create refs without passing in DataConnect */
  (vars: CreateRecipeVariables): MutationRef<CreateRecipeData, CreateRecipeVariables>;
}
export const createRecipeRef: CreateRecipeRef;
```
You can also pass in a `DataConnect` instance to the action shortcut function or `MutationRef` function.
```typescript
createRecipe(dc: DataConnect, vars: CreateRecipeVariables): MutationPromise<CreateRecipeData, CreateRecipeVariables>;

interface CreateRecipeRef {
  ...
  (dc: DataConnect, vars: CreateRecipeVariables): MutationRef<CreateRecipeData, CreateRecipeVariables>;
}
export const createRecipeRef: CreateRecipeRef;
```

If you need the name of the operation without creating a ref, you can retrieve the operation name by calling the `operationName` property on the createRecipeRef:
```typescript
const name = createRecipeRef.operationName;
console.log(name);
```

### Variables
The `CreateRecipe` mutation requires an argument of type `CreateRecipeVariables`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:

```typescript
export interface CreateRecipeVariables {
  title: string;
  instructions: string;
  nutritionalSummary: string;
  ingredientsUsed: string;
}
```
### Return Type
Recall that executing the `CreateRecipe` mutation returns a `MutationPromise` that resolves to an object with a `data` property.

The `data` property is an object of type `CreateRecipeData`, which is defined in [dataconnect-generated/index.d.ts](./index.d.ts). It has the following fields:
```typescript
export interface CreateRecipeData {
  recipe_insert: Recipe_Key;
}
```
### Using `CreateRecipe`'s action shortcut function

```typescript
import { getDataConnect } from 'firebase/data-connect';
import { connectorConfig, createRecipe, CreateRecipeVariables } from '@dataconnect/generated';

// The `CreateRecipe` mutation requires an argument of type `CreateRecipeVariables`:
const createRecipeVars: CreateRecipeVariables = {
  title: ..., 
  instructions: ..., 
  nutritionalSummary: ..., 
  ingredientsUsed: ..., 
};

// Call the `createRecipe()` function to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await createRecipe(createRecipeVars);
// Variables can be defined inline as well.
const { data } = await createRecipe({ title: ..., instructions: ..., nutritionalSummary: ..., ingredientsUsed: ..., });

// You can also pass in a `DataConnect` instance to the action shortcut function.
const dataConnect = getDataConnect(connectorConfig);
const { data } = await createRecipe(dataConnect, createRecipeVars);

console.log(data.recipe_insert);

// Or, you can use the `Promise` API.
createRecipe(createRecipeVars).then((response) => {
  const data = response.data;
  console.log(data.recipe_insert);
});
```

### Using `CreateRecipe`'s `MutationRef` function

```typescript
import { getDataConnect, executeMutation } from 'firebase/data-connect';
import { connectorConfig, createRecipeRef, CreateRecipeVariables } from '@dataconnect/generated';

// The `CreateRecipe` mutation requires an argument of type `CreateRecipeVariables`:
const createRecipeVars: CreateRecipeVariables = {
  title: ..., 
  instructions: ..., 
  nutritionalSummary: ..., 
  ingredientsUsed: ..., 
};

// Call the `createRecipeRef()` function to get a reference to the mutation.
const ref = createRecipeRef(createRecipeVars);
// Variables can be defined inline as well.
const ref = createRecipeRef({ title: ..., instructions: ..., nutritionalSummary: ..., ingredientsUsed: ..., });

// You can also pass in a `DataConnect` instance to the `MutationRef` function.
const dataConnect = getDataConnect(connectorConfig);
const ref = createRecipeRef(dataConnect, createRecipeVars);

// Call `executeMutation()` on the reference to execute the mutation.
// You can use the `await` keyword to wait for the promise to resolve.
const { data } = await executeMutation(ref);

console.log(data.recipe_insert);

// Or, you can use the `Promise` API.
executeMutation(ref).then((response) => {
  const data = response.data;
  console.log(data.recipe_insert);
});
```

