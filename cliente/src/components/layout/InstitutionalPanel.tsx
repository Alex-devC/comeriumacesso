import logo from '../../assets/comerium-acesso.png';
import { EquipmentDiagram } from './EquipmentDiagram';

export function InstitutionalPanel() {
  return (
    <section className="institutional-panel" aria-labelledby="product-name">
      <div className="brand-content">
        <div className="logo-frame"><img src={logo} alt="Logo oficial COMERIUM ACESSO" width="168" height="112" /></div>
        <p className="eyebrow">CONTROLE DE ACESSO MULTIMARCA</p>
        <h1 id="product-name">COMERIUM <span>ACESSO</span></h1>
        <p className="institutional-description">Uma plataforma pensada para conectar diferentes marcas e centralizar a gestão de acesso de pessoas e ambientes.</p>
        <blockquote>Tecnologia, segurança e controle em um só lugar.</blockquote>
      </div>
      <EquipmentDiagram />
      <div className="brand-signature"><span className="signature-line" />Integração que aproxima. Controle que simplifica.</div>
    </section>
  );
}
