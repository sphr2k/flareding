import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/Stack";
import { Token } from "@astryxdesign/core/Token";
import { Tokenizer, type TokenizerHandle } from "@astryxdesign/core/Tokenizer";
import { useRef } from "react";
import { client } from "../api.js";

const toItem = (name: string) => ({ id: name, label: name });
const source = {
  search: async (query: string) => (await client.tags.suggest({ query })).map(toItem),
  bootstrap: async () => (await client.tags.suggest({ query: "" })).map(toItem),
};

/** An input for tags that completes existing ones. */
export function TagInput({
  label,
  value,
  onChange,
  canCreate = false,
  onChangeQuery,
}: {
  label: string;
  value: string[];
  onChange: (tags: string[]) => void;
  canCreate?: boolean;
  onChangeQuery?: (query: string) => void;
}) {
  const field = useRef<TokenizerHandle>(null);
  const typed = useRef("");
  const change = (names: string[]) => onChange([...new Set(names.map((name) => name.trim()))]);
  return (
    <div
      onKeyDown={(event) => {
        // Enter before the suggestions are there. It must not submit the form around the field.
        const name = typed.current.trim();
        if (event.key !== "Enter" || event.nativeEvent.isComposing || event.defaultPrevented)
          return;
        if (!name) return;
        event.preventDefault();
        if (!canCreate) return;
        change([...value, name]);
        field.current?.setQuery("");
      }}
    >
      <Tokenizer
        handleRef={field}
        label={label}
        width="100%"
        searchSource={source}
        value={value.map(toItem)}
        hasCreate={canCreate}
        hasEntriesOnFocus
        onChangeQuery={(query) => {
          typed.current = query;
          onChangeQuery?.(query);
        }}
        onChange={(items) => change(items.map((item) => item.label))}
      />
    </div>
  );
}

/** The tags of a bookmark. A click filters by the tag. */
export function Tags({
  names,
  max = names.length,
  onPick,
}: {
  names: string[];
  max?: number;
  onPick: (tag: string) => void;
}) {
  if (!names.length) return null;
  const hidden = names.slice(max);
  return (
    <HStack className="tags" gap={1} wrap="wrap" align="center">
      {names.slice(0, max).map((name) => (
        <Token key={name} size="sm" label={name} onClick={() => onPick(name)} />
      ))}
      {hidden.length > 0 && (
        <span title={hidden.join(", ")}>
          <Text color="secondary">+{hidden.length}</Text>
        </span>
      )}
    </HStack>
  );
}
