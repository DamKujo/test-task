import { Button, Group, TextInput } from '@mantine/core';
import { useState, type FormEvent } from 'react';
import type { Product } from '@/entities/product';
import { parseArticle } from '@/shared/lib/article';
import { lookupErrorMessage, useProductLookup } from '../model/useProductLookup';

interface ArticleLookupFormProps {
  onFound: (product: Product) => void;
}

export function ArticleLookupForm({ onFound }: ArticleLookupFormProps) {
  const [text, setText] = useState('');
  const lookup = useProductLookup(onFound);
  const article = parseArticle(text);

  const hint = text.trim() !== '' && article === null ? 'Введите артикул или ссылку на товар' : null;
  const error = hint ?? (lookup.error ? lookupErrorMessage(lookup.error) : null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (article !== null && !lookup.isPending) {
      lookup.mutate(article);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Group align="flex-start" wrap="nowrap">
        <TextInput
          aria-label="Артикул или ссылка на товар"
          placeholder="Артикул или ссылка на товар"
          value={text}
          onChange={(event) => {
            setText(event.currentTarget.value);
            lookup.reset();
          }}
          error={error}
          disabled={lookup.isPending}
          style={{ flex: 1 }}
        />
        <Button type="submit" disabled={article === null} loading={lookup.isPending}>
          Скачать фото и видео
        </Button>
      </Group>
    </form>
  );
}
