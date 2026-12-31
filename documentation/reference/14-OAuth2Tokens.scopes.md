## OAuth2Tokens.scopes()

Returns the `scope` field as a list, whether the provider separates scopes with spaces or commas or sends an array. Throws an `Error` if the field is missing or the value is neither a string nor an array.

### Definition

```ts
function scopes(): string[];
```
