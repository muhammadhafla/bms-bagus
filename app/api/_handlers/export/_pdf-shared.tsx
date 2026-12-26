/* eslint-disable jsx-a11y/alt-text */
import React from 'react';
import path from 'path';
import fs from 'fs';
import { Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { generateCode128DataUrl, generateQrCodeDataUrl } from '@/lib/utils/barcode-generator';

export const DEFAULT_APP_ORIGIN = 'https://bms.bagusin.sbs';

export const sharedPdfStyles = StyleSheet.create({
  page: {
    flexDirection: 'column',
    paddingTop: 24,
    paddingBottom: 24,
    paddingHorizontal: 28,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: '#1f2937',
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: '#2563eb',
    paddingBottom: 10,
    marginBottom: 12,
  },
  companyBrand: {
    flexDirection: 'column',
    maxWidth: 220,
  },
  logo: {
    height: 36,
    width: 110,
    objectFit: 'contain',
    marginBottom: 3,
  },
  brandFallback: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  companySubtitle: {
    fontSize: 7.5,
    color: '#6b7280',
    marginTop: 2,
  },
  docTitleWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: {
    fontSize: 13.5,
    fontWeight: 'bold',
    color: '#111827',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  docSubtitle: {
    fontSize: 8,
    color: '#4b5563',
    marginTop: 2,
    textAlign: 'center',
  },
  docNumber: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#2563eb',
    marginTop: 3,
    textAlign: 'center',
  },
  barcodesWrapper: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
  },
  barcode128Img: {
    width: 128,
    height: 36,
    objectFit: 'contain',
  },
  qrCodeImg: {
    width: 40,
    height: 40,
    objectFit: 'contain',
  },
  barcodeCaption: {
    fontSize: 6,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 2,
  },
  infoSection: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  infoCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#f9fafb',
  },
  cardTitle: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#2563eb',
    textTransform: 'uppercase',
    marginBottom: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: '#dbeafe',
    paddingBottom: 2,
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: 2.5,
  },
  infoLabel: {
    width: 70,
    fontSize: 7.5,
    color: '#6b7280',
  },
  infoValue: {
    flex: 1,
    fontSize: 7.8,
    color: '#111827',
    fontWeight: 'bold',
  },
  infoValueNormal: {
    flex: 1,
    fontSize: 7.8,
    color: '#374151',
    fontWeight: 'normal',
  },
  metaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 4,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaItemLabel: {
    fontSize: 7.8,
    color: '#1e40af',
  },
  metaItemVal: {
    fontSize: 7.8,
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  table: {
    width: '100%',
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1f2937',
    color: '#ffffff',
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 2,
    fontWeight: 'bold',
    fontSize: 7.5,
    alignItems: 'center',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 4.5,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  tableRowAlt: {
    backgroundColor: '#f9fafb',
  },
  tableSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: '#f3f4f6',
    borderRadius: 3,
    marginTop: 4,
  },
  tableSummaryText: {
    fontSize: 8.5,
    fontWeight: 'bold',
    color: '#111827',
  },
  auditSection: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#f8fafc',
  },
  auditHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 0.5,
    borderBottomColor: '#cbd5e1',
    paddingBottom: 4,
    marginBottom: 6,
  },
  auditTitle: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#0f172a',
    letterSpacing: 0.5,
  },
  auditGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  auditCol: {
    flex: 1,
  },
  auditLabel: {
    fontSize: 7,
    color: '#64748b',
    textTransform: 'uppercase',
  },
  auditName: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#0f172a',
    marginTop: 1,
  },
  disclaimer: {
    fontSize: 7,
    color: '#64748b',
    fontStyle: 'italic',
    textAlign: 'center',
    borderTopWidth: 0.5,
    borderTopColor: '#e2e8f0',
    paddingTop: 4,
  },
});

export function loadCompanyLogoDataUrl(includeIconFallback = false): string {
  try {
    const candidates = [path.join(process.cwd(), 'public', 'images', 'logo.png')];
    if (includeIconFallback) {
      candidates.push(path.join(process.cwd(), 'public', 'icon-192x192.png'));
    }
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) return '';
    const logoBuffer = fs.readFileSync(found);
    return `data:image/png;base64,${logoBuffer.toString('base64')}`;
  } catch (logoErr) {
    console.warn('Could not read company logo from file:', logoErr);
    return '';
  }
}

export function resolveTrustedAppOrigin(): string {
  const rawAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!rawAppUrl) return DEFAULT_APP_ORIGIN;
  try {
    const parsedAppUrl = new URL(rawAppUrl);
    if (parsedAppUrl.protocol === 'http:' || parsedAppUrl.protocol === 'https:') {
      return parsedAppUrl.origin;
    }
  } catch {
    // fallback ke default appOrigin
  }
  return DEFAULT_APP_ORIGIN;
}

export async function generateDocumentBarcodes(
  code128Text: string,
  qrPath?: string,
): Promise<{ barcode128Url: string; qrCodeUrl: string }> {
  let barcode128Url = '';
  try {
    barcode128Url = await generateCode128DataUrl(code128Text, {
      scale: 3,
      height: 11,
      includeText: true,
    });
  } catch (barcodeErr) {
    console.warn('Could not generate document barcode:', barcodeErr);
  }

  let qrCodeUrl = '';
  if (qrPath) {
    try {
      const appOrigin = resolveTrustedAppOrigin();
      qrCodeUrl = await generateQrCodeDataUrl(`${appOrigin}${qrPath}`, { scale: 3 });
    } catch (qrErr) {
      console.warn('Could not generate document QR code:', qrErr);
    }
  }

  return { barcode128Url, qrCodeUrl };
}

export function createPdfInlineResponse(stream: unknown, filename: string): Response {
  return new Response(stream as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
    },
  });
}

type PdfViewStyle = React.ComponentProps<typeof View>['style'];
type PdfImageStyle = React.ComponentProps<typeof Image>['style'];

interface PdfDocumentHeaderProps {
  logoDataUrl?: string;
  companySubtitle: string;
  docTitle: string;
  docSubtitle: string;
  docNumber: string;
  barcode128Url?: string;
  barcode128Caption: string;
  qrCodeUrl?: string;
  qrCodeCaption?: string;
  badge?: React.ReactNode;
  containerStyle?: PdfViewStyle;
  brandStyle?: PdfViewStyle;
  logoStyle?: PdfImageStyle;
  titleWrapperStyle?: PdfViewStyle;
  barcodesStyle?: PdfViewStyle;
}

export const PdfDocumentHeader = ({
  logoDataUrl,
  companySubtitle,
  docTitle,
  docSubtitle,
  docNumber,
  barcode128Url,
  barcode128Caption,
  qrCodeUrl,
  qrCodeCaption = 'Scan HP/Kamera',
  badge,
  containerStyle,
  brandStyle,
  logoStyle,
  titleWrapperStyle,
  barcodesStyle,
}: PdfDocumentHeaderProps) => (
  <View
    style={
      containerStyle
        ? [sharedPdfStyles.headerContainer, containerStyle]
        : sharedPdfStyles.headerContainer
    }
  >
    <View style={brandStyle ? [sharedPdfStyles.companyBrand, brandStyle] : sharedPdfStyles.companyBrand}>
      {logoDataUrl ? (
        <Image src={logoDataUrl} style={logoStyle ? [sharedPdfStyles.logo, logoStyle] : sharedPdfStyles.logo} />
      ) : (
        <Text style={sharedPdfStyles.brandFallback}>BMS INVENTORY</Text>
      )}
      <Text style={sharedPdfStyles.companySubtitle}>{companySubtitle}</Text>
    </View>

    <View
      style={
        titleWrapperStyle
          ? [sharedPdfStyles.docTitleWrapper, titleWrapperStyle]
          : sharedPdfStyles.docTitleWrapper
      }
    >
      <Text style={sharedPdfStyles.docTitle}>{docTitle}</Text>
      <Text style={sharedPdfStyles.docSubtitle}>{docSubtitle}</Text>
      <Text style={sharedPdfStyles.docNumber}>{docNumber}</Text>
      {badge || null}
    </View>

    <View
      style={
        barcodesStyle
          ? [sharedPdfStyles.barcodesWrapper, barcodesStyle]
          : sharedPdfStyles.barcodesWrapper
      }
    >
      {barcode128Url ? (
        <View style={{ alignItems: 'center' }}>
          <Image src={barcode128Url} style={sharedPdfStyles.barcode128Img} />
          <Text style={sharedPdfStyles.barcodeCaption}>{barcode128Caption}</Text>
        </View>
      ) : null}

      {qrCodeUrl ? (
        <View style={{ alignItems: 'center' }}>
          <Image src={qrCodeUrl} style={sharedPdfStyles.qrCodeImg} />
          <Text style={sharedPdfStyles.barcodeCaption}>{qrCodeCaption}</Text>
        </View>
      ) : null}
    </View>
  </View>
);

export interface PdfInfoCardRow {
  label: string;
  value: string;
  bold?: boolean;
}

export const PdfInfoCard = ({
  title,
  rows,
  labelWidth = 70,
}: {
  title: string;
  rows: PdfInfoCardRow[];
  labelWidth?: number;
}) => (
  <View style={sharedPdfStyles.infoCard}>
    <Text style={sharedPdfStyles.cardTitle}>{title}</Text>
    {rows.map((row) => (
      <View style={sharedPdfStyles.infoRow} key={row.label}>
        <Text style={[sharedPdfStyles.infoLabel, { width: labelWidth }]}>{row.label}</Text>
        <Text
          style={row.bold === false ? sharedPdfStyles.infoValueNormal : sharedPdfStyles.infoValue}
        >
          : {row.value}
        </Text>
      </View>
    ))}
  </View>
);

export const PdfMetaBar = ({ items }: { items: Array<{ label: string; value: string }> }) => (
  <View style={sharedPdfStyles.metaBar}>
    {items.map((item) => (
      <View style={sharedPdfStyles.metaItem} key={item.label}>
        <Text style={sharedPdfStyles.metaItemLabel}>{item.label}</Text>
        <Text style={sharedPdfStyles.metaItemVal}>{item.value}</Text>
      </View>
    ))}
  </View>
);
