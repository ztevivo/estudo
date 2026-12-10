'use client';

interface CurrencyInputProps {
  /** Mesmo formato que já é usado em todo o sistema hoje: string com
   *  vírgula decimal, ex: "150,00" — só troca COMO a pessoa digita, não
   *  o que fica guardado, então não quebra nenhum lugar que já faz
   *  `Number(valor.replace(',', '.'))` no submit. */
  value: string;
  onChange: (value: string) => void;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  autoFocus?: boolean;
  id?: string;
  /** Quantas casas decimais deslizam depois da vírgula — 2 por padrão
   *  (dinheiro comum). Casos como preço por kWh precisam de mais
   *  precisão (ex: R$ 0,7582/kWh) — nesse caso passe 4. */
  casasDecimais?: number;
}

/**
 * Campo de valor em R$ com máscara automática, estilo maquininha de
 * cartão/caixa de loja: a pessoa só digita números, e a vírgula decimal
 * aparece e desliza sozinha conforme digita — 1 → 0,01 · 15 → 0,15 ·
 * 150 → 1,50 · 15000 → 150,00. Nunca precisa digitar a vírgula.
 *
 * Padrão do projeto: todo campo onde a pessoa digita um valor em R$ usa
 * este componente, em qualquer tela nova — não `<input inputMode="decimal">`
 * puro. (Não se aplica a percentuais, quantidades ou outros números que
 * não sejam dinheiro — esses continuam input comum.)
 */
export function CurrencyInput({ value, onChange, className, style, placeholder, autoFocus, id, casasDecimais = 2 }: CurrencyInputProps) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const digitos = e.target.value.replace(/\D/g, '');
    if (!digitos) {
      onChange('');
      return;
    }
    const centavos = digitos.padStart(casasDecimais + 1, '0');
    const inteiro = centavos.slice(0, -casasDecimais).replace(/^0+(?=\d)/, '');
    const decimal = centavos.slice(-casasDecimais);
    onChange(`${inteiro || '0'},${decimal}`);
  }

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      value={value}
      onChange={handleChange}
      placeholder={placeholder || '0,00'}
      className={className}
      style={style}
      autoFocus={autoFocus}
    />
  );
}
