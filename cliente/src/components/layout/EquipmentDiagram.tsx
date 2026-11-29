export function EquipmentDiagram() {
  return (
    <figure className="equipment-diagram" aria-label="Representação conceitual da integração de catracas, biometria e portas">
      <svg viewBox="0 0 360 184" fill="none" aria-hidden="true">
        <g className="diagram-lines" stroke="currentColor" strokeWidth="1">
          <path d="M60 105h240M180 39v66M70 67l110 38 110-38M70 143l110-38 110 38" />
          <circle cx="180" cy="105" r="49" strokeDasharray="3 5" />
          <circle cx="180" cy="105" r="61" opacity=".3" />
        </g>
        <g className="diagram-node" stroke="currentColor" strokeWidth="1.4">
          <rect x="154" y="80" width="52" height="50" rx="7" />
          <path d="M165 92h30m-30 8h30m-30 8h15m12 0h3m-30 10h30" />
          <circle cx="60" cy="105" r="19" /><path d="M60 92v25m-11-12h22m-11 0 8 10" />
          <circle cx="180" cy="31" r="19" /><circle cx="180" cy="27" r="5" /><path d="M170 40c1-8 19-8 20 0" />
          <circle cx="300" cy="105" r="19" /><rect x="293" y="102" width="14" height="11" rx="2" /><path d="M296 102v-4a4 4 0 0 1 8 0v4m-4 6v1" />
        </g>
        <g className="diagram-label" fill="currentColor" textAnchor="middle" fontSize="10.5">
          <text x="60" y="140">Catracas</text><text x="180" y="65">Biometria</text><text x="300" y="140">Portas</text><text x="180" y="153">COMERIUM ACESSO</text>
        </g>
      </svg>
      <figcaption>Diferentes equipamentos. Uma visão integrada.</figcaption>
    </figure>
  );
}
