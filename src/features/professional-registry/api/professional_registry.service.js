import http from '../../../shared/api/http-common';
import { downloadProtectedFile, downloadProtectedPdf, openProtectedFile } from '../../../shared/utils/pdfDownload';

const ROUTE = 'professional-registry';
// Search terms and bodies carry cédulas and emails: keep them out of the HTTP error telemetry.
const QUIET = { skipDovelaErrorCapture: true };
const JSON_REQUEST = { ...QUIET, headers: { 'Content-Type': 'application/json' } };

function buildQuery(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== false) query.set(key, value);
  });
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

// A backend older than the name split reads only `name` and answers exactly this when it is missing.
const OLD_NAME_REJECTION = 'El nombre debe tener entre 3 y 255 caracteres y solo letras.';
const isOldNameRejection = (error, body) => body?.givenNames !== undefined
  && error?.response?.status === 400
  && error.response.data?.code === 'VALIDATION'
  && error.response.data?.message === OLD_NAME_REJECTION;

class ProfessionalRegistryService {
  catalog() { return http.get(`/${ROUTE}/catalog`, QUIET); }
  list(params) { return http.get(`/${ROUTE}${buildQuery(params)}`, QUIET); }
  get(id) { return http.get(`/${ROUTE}/${id}`, QUIET); }
  // FUN 5.2 search box. The caller handles failures (an older backend answers 404) and may cancel with `signal`.
  lookup(q, { limit, signal } = {}) {
    return http.get(`/${ROUTE}/lookup${buildQuery({ q, limit })}`, { ...QUIET, skipErrorLog: true, signal });
  }
  // FUN 5.2 role picker. The caller falls back to the single-role form on any failure and may cancel with `signal`.
  roleEligibility(id, { signal } = {}) {
    return http.get(`/${ROUTE}/${id}/role-eligibility`, { ...QUIET, skipErrorLog: true, signal });
  }
  create(body) { return http.post(`/${ROUTE}`, body, JSON_REQUEST); }
  update(id, body) { return http.put(`/${ROUTE}/${id}`, body, JSON_REQUEST); }
  // `body` carries `givenNames` and `surnames` (or, the old way, one whole `name`). A backend older than the split
  // rejects the split for lacking `name`: the same correction is sent again once, joined into `name`.
  async setCanonicalName(id, body) {
    const url = `/${ROUTE}/${id}/canonical-name`;
    try {
      return await http.put(url, body, JSON_REQUEST);
    } catch (error) {
      if (!isOldNameRejection(error, body)) throw error;
      const { givenNames, surnames, ...rest } = body;
      return http.put(url, { ...rest, name: `${givenNames} ${surnames}`.trim() }, JSON_REQUEST);
    }
  }
  remove(id, body) { return http.delete(`/${ROUTE}/${id}`, { ...JSON_REQUEST, data: body }); }
  restore(id, body) { return http.post(`/${ROUTE}/${id}/restore`, body, JSON_REQUEST); }
  merge(id, body) { return http.post(`/${ROUTE}/${id}/merge`, body, JSON_REQUEST); }
  relink(id, participationId, body) { return http.post(`/${ROUTE}/${id}/participations/${participationId}/relink`, body, JSON_REQUEST); }
  // Certified work experiences ("Experiencia" tab). The create form is FormData (fields + optional `file`): the browser
  // sets the multipart boundary.
  listExperienceCertificates(id) { return http.get(`/${ROUTE}/${id}/experience-certificates`, QUIET); }
  createExperienceCertificate(id, formData) { return http.post(`/${ROUTE}/${id}/experience-certificates`, formData, QUIET); }
  deleteExperienceCertificate(id, certificateId, body) {
    return http.delete(`/${ROUTE}/${id}/experience-certificates/${certificateId}`, { ...JSON_REQUEST, data: body });
  }
  // The distinct support files of those experiences ({ ref, fileName, fileMimeType, fileSize, usedBy }), to share one
  // with a new experience (fileFrom). The caller falls back to the file input on any failure (an older backend: 404).
  listExperienceDocuments(id) { return http.get(`/${ROUTE}/${id}/experience-documents`, { ...QUIET, skipErrorLog: true }); }
  experienceCertificateFilePath(id, certificateId) { return `/${ROUTE}/${id}/experience-certificates/${certificateId}/file`; }
  // Downloads the support with the session token (the same helper as the other protected files of the app).
  downloadExperienceCertificateFile(id, certificateId, filename) {
    return downloadProtectedFile(this.experienceCertificateFilePath(id, certificateId), filename || 'soporte', QUIET);
  }
  // Registration validity certificates ("Cert. Vigencia" tab). The create form is FormData (code, issueDate,
  // expectedVersion and the required PDF `file`).
  listValidityCertificates(id) { return http.get(`/${ROUTE}/${id}/validity-certificates`, QUIET); }
  // FUN 5.2 pick: the same list, for prefilling the most recent certificate. The caller ignores any failure (an older
  // backend: 404; a role without registry read: 403) and may cancel with `signal`.
  validityCertificatesForPick(id, { signal } = {}) {
    return http.get(`/${ROUTE}/${id}/validity-certificates`, { ...QUIET, skipErrorLog: true, signal });
  }
  createValidityCertificate(id, formData) { return http.post(`/${ROUTE}/${id}/validity-certificates`, formData, QUIET); }
  deleteValidityCertificate(id, certificateId, body) {
    return http.delete(`/${ROUTE}/${id}/validity-certificates/${certificateId}`, { ...JSON_REQUEST, data: body });
  }
  validityCertificateFilePath(id, certificateId) { return `/${ROUTE}/${id}/validity-certificates/${certificateId}/file`; }
  downloadValidityCertificateFile(id, certificateId, filename) {
    return downloadProtectedFile(this.validityCertificateFilePath(id, certificateId), filename || 'certificado-vigencia.pdf', QUIET);
  }
  // Postgraduate degrees ("Postgrado" tab). Create and edit are FormData (fields + an optional support `file`, or
  // `removeFile` on an edit). The caller handles a failed list: an older backend answers 404 without the NOT_FOUND code.
  listPostgraduates(id) { return http.get(`/${ROUTE}/${id}/postgraduates`, { ...QUIET, skipErrorLog: true }); }
  createPostgraduate(id, formData) { return http.post(`/${ROUTE}/${id}/postgraduates`, formData, QUIET); }
  updatePostgraduate(id, postgraduateId, formData) {
    return http.put(`/${ROUTE}/${id}/postgraduates/${postgraduateId}`, formData, QUIET);
  }
  deletePostgraduate(id, postgraduateId, body) {
    return http.delete(`/${ROUTE}/${id}/postgraduates/${postgraduateId}`, { ...JSON_REQUEST, data: body });
  }
  postgraduateFilePath(id, postgraduateId) { return `/${ROUTE}/${id}/postgraduates/${postgraduateId}/file`; }
  // Opens the support in a new tab with the session token.
  openPostgraduateFile(id, postgraduateId) { return openProtectedFile(this.postgraduateFilePath(id, postgraduateId), QUIET); }
  // "Informe de verificación de idoneidad y experiencia" of one role: the expedientes it lists ({ role, academicTraining,
  // version, data: [{ fun0Id, expediente, actuacion, radicationDate, inProcess }] }) and the closed PDF, which lists
  // every expediente of the role, downloaded with the session token. Both are for writers; an older backend answers 404.
  verificationRequests(id, roleCode) {
    return http.get(`/${ROUTE}/${id}/roles/${encodeURIComponent(roleCode)}/verification-report/requests`, QUIET);
  }
  verificationReportPath(id, roleCode) {
    return `/${ROUTE}/${id}/roles/${encodeURIComponent(roleCode)}/verification-report`;
  }
  downloadVerificationReport(id, roleCode, filename) {
    return downloadProtectedPdf(this.verificationReportPath(id, roleCode), filename || 'informe-verificacion.pdf', QUIET);
  }
  reviewSummary() { return http.get(`/${ROUTE}/review/summary`, QUIET); }
  review(params) { return http.get(`/${ROUTE}/review${buildQuery(params)}`, QUIET); }
  resolve(body) { return http.post(`/${ROUTE}/review/resolve`, body, JSON_REQUEST); }
  consolidate(body) { return http.post(`/${ROUTE}/consolidate`, body, JSON_REQUEST); }
}

export default new ProfessionalRegistryService();
