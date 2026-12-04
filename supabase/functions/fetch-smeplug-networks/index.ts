import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { requireSmeplugSecretKey } = await import("../_shared/vendor-secrets.ts");
    const SECRET_KEY = await requireSmeplugSecretKey(supabase);

    // Get authenticated user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Fetching networks from SMEPLUG API...');

    // Fetch networks from SMEPLUG API
    const response = await fetch('https://smeplug.ng/api/v1/networks', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('SMEPLUG API error:', errorText);
      throw new Error(`SMEPLUG API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    console.log('SMEPLUG networks response:', JSON.stringify(data, null, 2));

    // Transform the networks object into an array
    const networksArray: Array<{ id: string; name: string; network_id: string }> = [];
    
    // Handle both possible response structures
    const networksData = data.networks || (data.data && data.data.networks);
    
    const canonicalNetwork = (name: string) => {
      const key = name.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (key.includes('MTN')) return 'MTN';
      if (key.includes('AIRTEL')) return 'Airtel';
      if (key.includes('GLO')) return 'Glo';
      if (key.includes('9MOBILE') || key.includes('ETISALAT') || key === 'T2') return '9Mobile';
      return null;
    };

    if (networksData) {
      const entries = Object.entries(networksData);
      for (const [network_id, name] of entries) {
        const displayName = canonicalNetwork(String(name));
        if (!displayName) continue;
        networksArray.push({
          id: network_id,
          name: displayName,
          network_id: network_id
        });
      }
    }

    return new Response(
      JSON.stringify({ 
        success: true,
        data: networksArray,
        metadata: {
          total_networks: networksArray.length,
          source: 'smeplug'
        }
      }),
      { 
        status: 200, 
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('Error in fetch-smeplug-networks function:', error);
    
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }),
      { 
        status: 500, 
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } 
      }
    );
  }
});
