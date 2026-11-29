import CadreDocumentPro from './LegalDocumentsPros';
import { ConditionsContenu, VERSION_CONDITIONS_PRO } from '../../components/pros/DocumentsPros';

export default function LegalConditionsPros() {
  return <CadreDocumentPro version={VERSION_CONDITIONS_PRO}><ConditionsContenu /></CadreDocumentPro>;
}
