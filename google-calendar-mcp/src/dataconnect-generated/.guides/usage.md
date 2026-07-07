# Basic Usage

Always prioritize using a supported framework over using the generated SDK
directly. Supported frameworks simplify the developer experience and help ensure
best practices are followed.





## Advanced Usage
If a user is not using a supported framework, they can use the generated SDK directly.

Here's an example of how to use it with the first 5 operations:

```js
import { createInventoryItem, createRecipe, listUserRecipes, getInventoryStatus } from '@dataconnect/generated';


// Operation CreateInventoryItem:  For variables, look at type CreateInventoryItemVars in ../index.d.ts
const { data } = await CreateInventoryItem(dataConnect, createInventoryItemVars);

// Operation CreateRecipe:  For variables, look at type CreateRecipeVars in ../index.d.ts
const { data } = await CreateRecipe(dataConnect, createRecipeVars);

// Operation ListUserRecipes: 
const { data } = await ListUserRecipes(dataConnect);

// Operation GetInventoryStatus: 
const { data } = await GetInventoryStatus(dataConnect);


```