import {Linking, Share} from 'react-native';
import {FileSystem, Dirs} from 'react-native-file-access';
import type {CartItem} from '../types';
import {formatRupees} from '../utils/helpers';

export const billService = {
  generateBillText(items: CartItem[], customerName: string): string {
    const shopName = 'VELANGINI MEDICALS';
    const phone = '9912088490';
    const border = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━';
    const date = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const time = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    let text = `${border}\n`;
    text += `       ${shopName}      \n`;
    text += `     📞 ${phone}             \n`;
    text += `${border}\n`;
    text += `Date: ${date}  Time: ${time}\n`;
    if (customerName.trim()) {
      text += `To: ${customerName.trim()}\n`;
    }
    text += `${border}\n`;
    text += `MEDICINE          QTY    RATE   AMT\n`;
    
    let total = 0;
    items.forEach(item => {
      const rate = item.pricePerUnit;
      const amt = item.soldQuantity * rate;
      total += amt;
      
      const unitLabel = item.soldUnitType.toUpperCase();
      text += `${item.medicineName}\n`;
      text += `  ${item.soldQuantity} ${unitLabel}             ${formatRupees(rate)}   ${formatRupees(amt)}\n`;
    });
    
    text += `${border}\n`;
    text += `TOTAL:                       ${formatRupees(total)}\n`;
    text += `${border}\n`;
    text += `Thank you for your purchase!\n`;
    
    return text;
  },

  async shareViaWhatsApp(billText: string): Promise<void> {
    const url = `whatsapp://send?text=${encodeURIComponent(billText)}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Share.share({
          message: billText,
        });
      }
    } catch {
      await Share.share({
        message: billText,
      });
    }
  },

  async downloadBill(billText: string, customerName: string): Promise<string> {
    const cleanName = customerName.replace(/[^a-zA-Z0-9]/g, '_') || 'Guest';
    const timestamp = Date.now();
    const fileName = `Bill_${cleanName}_${timestamp}.txt`;
    
    const dir = Dirs.DocumentDir;
    const path = `${dir}/${fileName}`;
    await FileSystem.writeFile(path, billText, 'utf8');
    return path;
  }
};
