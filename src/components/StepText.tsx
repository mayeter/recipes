import { stepParts, type ViewOptions, type Ingredient } from '../../shared/recipe.js';

export function StepText({ text, ingredients, view }: { text: string; ingredients: Ingredient[]; view: ViewOptions }) {
  return (
    <p className="step-text">
      {stepParts(text, ingredients, view).map((p, i) => (p.kind === 'ingredient' ? <strong key={i}>{p.text}</strong> : p.text))}
    </p>
  );
}
